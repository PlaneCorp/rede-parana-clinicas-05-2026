(function () {
  const sourceRows = Array.isArray(window.NETWORK_DATA) ? window.NETWORK_DATA : [];
  const meta = window.NETWORK_META || {};

  const filterConfigs = [
    { key: "plano", label: "Plano", searchable: false },
    { key: "cidade", label: "Cidade", searchable: true },
    { key: "regiaoSaude", label: "Região saúde", searchable: true },
    { key: "especialidade", label: "Especialidade", searchable: true },
    { key: "tipoEstabelecimento", label: "Tipo de estabelecimento", searchable: true },
    { key: "bairro", label: "Bairro", searchable: true },
    { key: "tipoAtendimento", label: "Tipo atendimento", searchable: true },
  ];

  const labels = {
    nome: "Prestador",
    plano: "Plano",
    especialidade: "Especialidade",
    tipoEstabelecimento: "Tipo",
    endereco: "Endereço",
    bairro: "Bairro",
    cidade: "Cidade",
    regiaoSaude: "Região saúde",
    estado: "Estado",
    fone: "Contato",
    tipoAtendimento: "Atendimento",
  };

  const state = {
    query: "",
    selected: Object.fromEntries(filterConfigs.map((item) => [item.key, new Set()])),
    filterSearch: Object.fromEntries(filterConfigs.map((item) => [item.key, ""])),
    visibleLimit: 80,
  };

  const rows = sourceRows.map((row, index) => ({
    ...row,
    id: index,
    searchText: normalize(Object.values(row).join(" ")),
  }));

  const elements = {
    filtersRoot: document.getElementById("filtersRoot"),
    globalSearch: document.getElementById("globalSearch"),
    resultsBody: document.getElementById("resultsBody"),
    resultCount: document.getElementById("resultCount"),
    resultContext: document.getElementById("resultContext"),
    selectedChips: document.getElementById("selectedChips"),
    activeFilterCount: document.getElementById("activeFilterCount"),
    emptyState: document.getElementById("emptyState"),
    loadMoreButton: document.getElementById("loadMoreButton"),
    clearButton: document.getElementById("clearButton"),
    pdfButton: document.getElementById("pdfButton"),
    printArea: document.getElementById("printArea"),
    metricProviders: document.getElementById("metricProviders"),
    metricCities: document.getElementById("metricCities"),
    metricSpecialties: document.getElementById("metricSpecialties"),
  };

  let filteredRows = rows;
  let renderQueued = false;

  init();

  function init() {
    renderFilterShell();
    renderMetrics();
    bindEvents();
    scheduleRender();
  }

  function bindEvents() {
    elements.globalSearch.addEventListener("input", (event) => {
      state.query = event.target.value;
      state.visibleLimit = 80;
      scheduleRender();
    });

    elements.filtersRoot.addEventListener("input", (event) => {
      const input = event.target.closest("[data-filter-search]");
      if (!input) return;
      state.filterSearch[input.dataset.filterSearch] = input.value;
      scheduleRender();
    });

    elements.filtersRoot.addEventListener("click", (event) => {
      const button = event.target.closest("[data-filter-key]");
      if (!button) return;

      const key = button.dataset.filterKey;
      const value = button.dataset.filterValue;
      const selected = state.selected[key];

      if (selected.has(value)) {
        selected.delete(value);
      } else {
        selected.add(value);
      }
      state.visibleLimit = 80;
      scheduleRender();
    });

    elements.selectedChips.addEventListener("click", (event) => {
      const button = event.target.closest("[data-chip-key]");
      if (!button) return;
      state.selected[button.dataset.chipKey].delete(button.dataset.chipValue);
      state.visibleLimit = 80;
      scheduleRender();
    });

    elements.clearButton.addEventListener("click", () => {
      elements.globalSearch.value = "";
      state.query = "";
      state.visibleLimit = 80;
      filterConfigs.forEach((config) => {
        state.selected[config.key].clear();
        state.filterSearch[config.key] = "";
      });
      document.querySelectorAll("[data-filter-search]").forEach((input) => {
        input.value = "";
      });
      scheduleRender();
    });

    elements.loadMoreButton.addEventListener("click", () => {
      state.visibleLimit += 80;
      scheduleRender();
    });

    elements.pdfButton.addEventListener("click", exportPdf);

    window.addEventListener("afterprint", () => {
      elements.printArea.innerHTML = "";
    });
  }

  function renderFilterShell() {
    elements.filtersRoot.innerHTML = filterConfigs
      .map((config) => {
        const search = config.searchable
          ? `<input class="filter-search" type="search" autocomplete="off" placeholder="Filtrar ${escapeHtml(
              config.label.toLowerCase(),
            )}" data-filter-search="${config.key}" />`
          : "";

        return `
          <section class="filter-group" data-filter-group="${config.key}">
            <div class="filter-heading">
              <h3>${escapeHtml(config.label)}</h3>
              <span data-filter-total="${config.key}">0</span>
            </div>
            ${search}
            <div class="filter-options" data-filter-options="${config.key}"></div>
          </section>
        `;
      })
      .join("");
  }

  function renderMetrics() {
    elements.metricProviders.textContent = formatNumber(uniqueCount(rows, "nome"));
    elements.metricCities.textContent = formatNumber(uniqueCount(rows, "cidade"));
    elements.metricSpecialties.textContent = formatNumber(uniqueCount(rows, "especialidade"));
  }

  function scheduleRender() {
    if (renderQueued) return;
    renderQueued = true;
    window.requestAnimationFrame(() => {
      renderQueued = false;
      render();
    });
  }

  function render() {
    filteredRows = rows.filter((row) => rowMatches(row));
    renderFilters();
    renderSelectedChips();
    renderResults();
  }

  function renderFilters() {
    const activeCount = activeFilterPairs().length;
    elements.activeFilterCount.textContent = `${activeCount} ${activeCount === 1 ? "ativo" : "ativos"}`;

    filterConfigs.forEach((config) => {
      const options = buildFilterOptions(config.key);
      const searchTerm = normalize(state.filterSearch[config.key]);
      const selected = state.selected[config.key];
      const visibleOptions = options
        .filter((option) => {
          if (!searchTerm) return option.count > 0 || selected.has(option.value);
          return normalize(displayValue(option.value)).includes(searchTerm);
        })
        .slice(0, 120);

      const root = document.querySelector(`[data-filter-options="${config.key}"]`);
      const total = document.querySelector(`[data-filter-total="${config.key}"]`);
      total.textContent = `${options.filter((option) => option.count > 0).length}`;

      root.innerHTML = visibleOptions
        .map((option) => {
          const isSelected = selected.has(option.value);
          return `
            <button
              class="filter-option ${isSelected ? "is-selected" : ""}"
              type="button"
              data-filter-key="${config.key}"
              data-filter-value="${escapeAttribute(option.value)}"
            >
              <span>${escapeHtml(displayValue(option.value))}</span>
              <span class="count">${formatNumber(option.count)}</span>
            </button>
          `;
        })
        .join("");
    });
  }

  function buildFilterOptions(key) {
    const counts = new Map();
    rows.forEach((row) => {
      if (!rowMatches(row, key)) return;
      const value = row[key] || "";
      counts.set(value, (counts.get(value) || 0) + 1);
    });

    state.selected[key].forEach((value) => {
      if (!counts.has(value)) counts.set(value, 0);
    });

    return Array.from(counts, ([value, count]) => ({ value, count })).sort((a, b) => {
      const aSelected = state.selected[key].has(a.value);
      const bSelected = state.selected[key].has(b.value);
      if (aSelected !== bSelected) return aSelected ? -1 : 1;
      return displayValue(a.value).localeCompare(displayValue(b.value), "pt-BR");
    });
  }

  function renderSelectedChips() {
    const chips = activeFilterPairs();
    elements.selectedChips.innerHTML = chips
      .map(
        ({ key, value, label }) => `
          <button type="button" data-chip-key="${key}" data-chip-value="${escapeAttribute(value)}">
            ${escapeHtml(label)}: ${escapeHtml(displayValue(value))}
          </button>
        `,
      )
      .join("");
  }

  function renderResults() {
    const total = filteredRows.length;
    const visibleRows = filteredRows.slice(0, state.visibleLimit);

    elements.resultCount.textContent = `${formatNumber(total)} ${total === 1 ? "registro" : "registros"}`;
    elements.resultContext.textContent =
      total === rows.length ? "na base completa" : "na seleção atual";

    elements.emptyState.hidden = total !== 0;
    elements.loadMoreButton.hidden = total <= visibleRows.length;
    elements.loadMoreButton.textContent = `Mostrar mais ${formatNumber(
      Math.min(80, total - visibleRows.length),
    )}`;

    elements.resultsBody.innerHTML = visibleRows.map(resultRowTemplate).join("");
  }

  function resultRowTemplate(row) {
    const location = [row.bairro, row.cidade, row.estado].filter(Boolean).join(" · ");
    const address = row.endereco || "Endereço não informado";
    const phone = row.fone || "Telefone não informado";

    return `
      <tr>
        <td data-label="${labels.nome}">
          <span class="provider-name">${escapeHtml(row.nome)}</span>
          <span class="muted-line">${escapeHtml(row.tipoAtendimento || "Atendimento não informado")}</span>
        </td>
        <td data-label="${labels.plano}"><span class="badge">${escapeHtml(row.plano || "Sem plano")}</span></td>
        <td data-label="${labels.especialidade}">${escapeHtml(row.especialidade || "Não informada")}</td>
        <td data-label="${labels.tipoEstabelecimento}">${escapeHtml(row.tipoEstabelecimento || "Não informado")}</td>
        <td data-label="${labels.endereco}">
          ${escapeHtml(location || "Localização não informada")}
          <span class="muted-line">${escapeHtml(address)}</span>
        </td>
        <td data-label="${labels.fone}">${escapeHtml(phone)}</td>
      </tr>
    `;
  }

  function rowMatches(row, excludeKey) {
    if (state.query && !row.searchText.includes(normalize(state.query))) return false;

    for (const config of filterConfigs) {
      if (config.key === excludeKey) continue;
      const selected = state.selected[config.key];
      if (selected.size > 0 && !selected.has(row[config.key] || "")) {
        return false;
      }
    }

    return true;
  }

  function activeFilterPairs() {
    return filterConfigs.flatMap((config) =>
      Array.from(state.selected[config.key]).map((value) => ({
        key: config.key,
        label: config.label,
        value,
      })),
    );
  }

  function exportPdf() {
    if (!filteredRows.length) return;
    if (
      filteredRows.length > 700 &&
      !window.confirm(`A seleção tem ${formatNumber(filteredRows.length)} registros. O PDF pode ficar extenso. Continuar?`)
    ) {
      return;
    }

    const filters = activeFilterPairs();
    const filterText = filters.length
      ? filters.map(({ label, value }) => `${label}: ${displayValue(value)}`).join(" | ")
      : "Sem filtros";
    const generatedAt = new Date().toLocaleString("pt-BR", {
      dateStyle: "short",
      timeStyle: "short",
    });

    elements.printArea.innerHTML = `
      <h1>Rede credenciada Paraná</h1>
      <div class="print-meta">
        ${escapeHtml(formatNumber(filteredRows.length))} registros exportados · ${escapeHtml(generatedAt)}
        ${meta.sourceFile ? ` · Fonte: ${escapeHtml(meta.sourceFile)}` : ""}
      </div>
      <div class="print-filters"><strong>Filtros:</strong> ${escapeHtml(filterText)}</div>
      <table class="print-table">
        <thead>
          <tr>
            <th>Prestador</th>
            <th>Plano</th>
            <th>Especialidade</th>
            <th>Tipo</th>
            <th>Endereço</th>
            <th>Cidade</th>
            <th>Contato</th>
          </tr>
        </thead>
        <tbody>
          ${filteredRows
            .map(
              (row) => `
                <tr>
                  <td>${escapeHtml(row.nome)}</td>
                  <td>${escapeHtml(row.plano)}</td>
                  <td>${escapeHtml(row.especialidade)}</td>
                  <td>${escapeHtml(row.tipoEstabelecimento)}</td>
                  <td>${escapeHtml([row.endereco, row.bairro].filter(Boolean).join(" - "))}</td>
                  <td>${escapeHtml([row.cidade, row.estado].filter(Boolean).join(" / "))}</td>
                  <td>${escapeHtml(row.fone)}</td>
                </tr>
              `,
            )
            .join("")}
        </tbody>
      </table>
    `;

    window.print();
  }

  function uniqueCount(items, key) {
    return new Set(items.map((item) => item[key]).filter(Boolean)).size;
  }

  function displayValue(value) {
    return value || "Sem informação";
  }

  function normalize(value) {
    return String(value || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .trim();
  }

  function formatNumber(value) {
    return Number(value || 0).toLocaleString("pt-BR");
  }

  function escapeHtml(value) {
    return String(value || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function escapeAttribute(value) {
    return escapeHtml(value).replace(/`/g, "&#096;");
  }
})();
