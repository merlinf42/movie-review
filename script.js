const STORAGE_KEY = "movie-tier-list-state-v1";
const TMDB_IMAGE_BASE = "https://image.tmdb.org/t/p/w342";
const MAX_LOCAL_IMAGE_WIDTH = 520;
const LOCAL_IMAGE_QUALITY = 0.86;

const columns = ["unranked", "hot", "top", "elite", "npc", "bad"];
const exportColumns = ["hot", "top", "elite", "npc", "bad"];
const tierLabels = {
  hot: "夯",
  top: "顶级",
  elite: "人上人",
  npc: "NPC",
  bad: "拉完了",
  unranked: "待排名",
};
const tierColors = {
  hot: "#f3b7b3",
  top: "#f5c4ba",
  elite: "#f7d5bd",
  npc: "#f8e6b7",
  bad: "#fff0ae",
  unranked: "#f2f0eb",
};
const exportConfig = {
  width: 1600,
  margin: 48,
  headerHeight: 72,
  footerHeight: 52,
  labelWidth: 170,
  rowGap: 14,
  lanePadding: 18,
  posterWidth: 112,
  posterHeight: 168,
  posterGap: 16,
  titleHeight: 40,
  rowMinHeight: 220,
};

let state = loadState();
let selectedSearchMovie = null;
let draggedMovieId = null;

const elements = {
  uploadTab: document.querySelector("#uploadTab"),
  searchTab: document.querySelector("#searchTab"),
  uploadPanel: document.querySelector("#uploadPanel"),
  searchPanel: document.querySelector("#searchPanel"),
  localTitleInput: document.querySelector("#localTitleInput"),
  posterFileInput: document.querySelector("#posterFileInput"),
  selectedFileName: document.querySelector("#selectedFileName"),
  addLocalButton: document.querySelector("#addLocalButton"),
  uploadStatus: document.querySelector("#uploadStatus"),
  openToolsButton: document.querySelector("#openToolsButton"),
  closeToolsButton: document.querySelector("#closeToolsButton"),
  toolOverlay: document.querySelector("#toolOverlay"),
  apiKeyInput: document.querySelector("#apiKeyInput"),
  searchInput: document.querySelector("#searchInput"),
  searchButton: document.querySelector("#searchButton"),
  searchStatus: document.querySelector("#searchStatus"),
  searchResults: document.querySelector("#searchResults"),
  confirmSearchButton: document.querySelector("#confirmSearchButton"),
  exportImageButton: document.querySelector("#exportImageButton"),
  exportStatus: document.querySelector("#exportStatus"),
  clearAllButton: document.querySelector("#clearAllButton"),
  deleteZone: document.querySelector("#deleteZone"),
};

elements.apiKeyInput.value = state.apiCredential || "";

elements.openToolsButton.addEventListener("click", openTools);
elements.closeToolsButton.addEventListener("click", closeTools);
elements.uploadTab.addEventListener("click", () => setActiveTab("upload"));
elements.searchTab.addEventListener("click", () => setActiveTab("search"));
elements.posterFileInput.addEventListener("change", updateSelectedFileName);
elements.addLocalButton.addEventListener("click", addLocalMovie);
elements.searchButton.addEventListener("click", searchMovies);
elements.confirmSearchButton.addEventListener("click", addSelectedSearchMovie);
elements.exportImageButton.addEventListener("click", exportRankImage);
elements.clearAllButton.addEventListener("click", clearAllMovies);
elements.apiKeyInput.addEventListener("input", saveApiCredential);
elements.searchInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    searchMovies();
  }
});
elements.toolOverlay.addEventListener("click", (event) => {
  if (event.target === elements.toolOverlay) {
    closeTools();
  }
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !elements.toolOverlay.classList.contains("is-hidden")) {
    closeTools();
  }
});

document.querySelectorAll(".poster-lane").forEach((lane) => {
  lane.addEventListener("dragover", handleLaneDragOver);
  lane.addEventListener("dragleave", handleLaneDragLeave);
  lane.addEventListener("drop", handleLaneDrop);
});

elements.deleteZone.addEventListener("dragover", (event) => {
  event.preventDefault();
  elements.deleteZone.classList.add("is-active");
});

elements.deleteZone.addEventListener("dragleave", () => {
  elements.deleteZone.classList.remove("is-active");
});

elements.deleteZone.addEventListener("drop", (event) => {
  event.preventDefault();
  elements.deleteZone.classList.remove("is-active");

  if (!draggedMovieId) {
    return;
  }

  removeMovie(draggedMovieId);
});

renderBoard();

function loadState() {
  try {
    const savedState = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (!savedState || typeof savedState !== "object") {
      return createDefaultState();
    }

    const normalized = createDefaultState();
    normalized.movies = savedState.movies && typeof savedState.movies === "object" ? savedState.movies : {};
    normalized.apiCredential = typeof savedState.apiCredential === "string" ? savedState.apiCredential : "";

    columns.forEach((column) => {
      normalized.columns[column] = Array.isArray(savedState.columns?.[column])
        ? savedState.columns[column].filter((id) => normalized.movies[id])
        : [];
    });

    Object.keys(normalized.movies).forEach((id) => {
      const isPlaced = columns.some((column) => normalized.columns[column].includes(id));
      if (!isPlaced) {
        normalized.columns.unranked.push(id);
      }
    });

    return normalized;
  } catch {
    return createDefaultState();
  }
}

function createDefaultState() {
  return {
    movies: {},
    columns: Object.fromEntries(columns.map((column) => [column, []])),
    apiCredential: "",
  };
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    throw new Error("保存失败，可能是浏览器本地存储空间不足。");
  }
}

function saveApiCredential() {
  state.apiCredential = elements.apiKeyInput.value.trim();
  saveState();
}

function openTools() {
  elements.toolOverlay.classList.remove("is-hidden");
  elements.toolOverlay.setAttribute("aria-hidden", "false");

  const focusTarget = elements.uploadPanel.classList.contains("is-hidden") ? elements.searchInput : elements.localTitleInput;
  requestAnimationFrame(() => focusTarget.focus());
}

function closeTools() {
  elements.toolOverlay.classList.add("is-hidden");
  elements.toolOverlay.setAttribute("aria-hidden", "true");
  elements.openToolsButton.focus();
}

function setActiveTab(tabName) {
  const isUpload = tabName === "upload";

  elements.uploadTab.classList.toggle("is-active", isUpload);
  elements.uploadTab.setAttribute("aria-selected", String(isUpload));
  elements.searchTab.classList.toggle("is-active", !isUpload);
  elements.searchTab.setAttribute("aria-selected", String(!isUpload));
  elements.uploadPanel.classList.toggle("is-hidden", !isUpload);
  elements.searchPanel.classList.toggle("is-hidden", isUpload);
}

function updateSelectedFileName() {
  const file = elements.posterFileInput.files?.[0];
  elements.selectedFileName.textContent = file ? file.name : "支持 JPG、PNG、WebP";
}

async function addLocalMovie() {
  const file = elements.posterFileInput.files?.[0];
  const typedTitle = elements.localTitleInput.value.trim();

  if (!file) {
    setUploadStatus("请先选择一张本地海报。");
    return;
  }

  if (!file.type.startsWith("image/")) {
    setUploadStatus("请选择图片文件。");
    return;
  }

  const title = typedTitle || file.name.replace(/\.[^.]+$/, "");
  const duplicate = Object.values(state.movies).some(
    (movie) => movie.source === "local" && movie.title.trim().toLowerCase() === title.toLowerCase(),
  );

  if (duplicate) {
    setUploadStatus("这个本地电影名已经添加过了。");
    return;
  }

  setUploadStatus("正在处理海报...");
  elements.addLocalButton.disabled = true;

  try {
    const posterUrl = await fileToCompressedDataUrl(file);
    const uid = `local-${Date.now()}-${Math.random().toString(16).slice(2)}`;

    state.movies[uid] = {
      uid,
      source: "local",
      title,
      year: "",
      posterUrl,
    };
    state.columns.unranked.push(uid);

    try {
      saveState();
    } catch (error) {
      removeMovieFromMemory(uid);
      throw error;
    }

    renderBoard();

    elements.localTitleInput.value = "";
    elements.posterFileInput.value = "";
    updateSelectedFileName();
    setUploadStatus("已添加到待排名。");
  } catch (error) {
    setUploadStatus(`处理图片失败：${error.message}`);
  } finally {
    elements.addLocalButton.disabled = false;
  }
}

async function fileToCompressedDataUrl(file) {
  const dataUrl = await readFileAsDataUrl(file);
  const image = await loadImage(dataUrl);
  const scale = Math.min(1, MAX_LOCAL_IMAGE_WIDTH / image.naturalWidth);
  const width = Math.max(1, Math.round(image.naturalWidth * scale));
  const height = Math.max(1, Math.round(image.naturalHeight * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const context = canvas.getContext("2d");
  context.drawImage(image, 0, 0, width, height);

  return canvas.toDataURL("image/jpeg", LOCAL_IMAGE_QUALITY);
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => resolve(reader.result));
    reader.addEventListener("error", () => reject(new Error("读取文件失败")));
    reader.readAsDataURL(file);
  });
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.addEventListener("load", () => resolve(image));
    image.addEventListener("error", () => reject(new Error("图片无法加载")));
    image.src = src;
  });
}

async function searchMovies() {
  const query = elements.searchInput.value.trim();
  const credential = elements.apiKeyInput.value.trim();

  selectedSearchMovie = null;
  elements.confirmSearchButton.classList.add("is-hidden");
  elements.searchResults.innerHTML = "";

  if (!credential) {
    setSearchStatus("请先填写 TMDB API Key 或 Read Access Token。");
    return;
  }

  if (!query) {
    setSearchStatus("请输入电影名。");
    return;
  }

  state.apiCredential = credential;
  saveState();
  setSearchStatus("正在搜索...");
  elements.searchButton.disabled = true;

  try {
    const results = await fetchTmdbMovies(query, credential);
    const moviesWithPoster = results
      .filter((movie) => movie.poster_path)
      .slice(0, 12)
      .map((movie) => ({
        uid: `tmdb-${movie.id}`,
        source: "tmdb",
        tmdbId: movie.id,
        title: movie.title || movie.name || "未命名电影",
        originalTitle: movie.original_title || "",
        year: movie.release_date ? movie.release_date.slice(0, 4) : "",
        posterUrl: `${TMDB_IMAGE_BASE}${movie.poster_path}`,
      }));

    renderSearchResults(moviesWithPoster);
    setSearchStatus(moviesWithPoster.length ? `找到 ${moviesWithPoster.length} 个候选结果。` : "没找到带海报的结果。");
  } catch (error) {
    setSearchStatus(`搜索失败：${error.message}`);
  } finally {
    elements.searchButton.disabled = false;
  }
}

async function fetchTmdbMovies(query, credential) {
  const url = new URL("https://api.themoviedb.org/3/search/movie");
  url.searchParams.set("query", query);
  url.searchParams.set("include_adult", "false");
  url.searchParams.set("language", "zh-CN");
  url.searchParams.set("page", "1");

  const options = { headers: {} };
  const normalizedCredential = credential.replace(/^Bearer\s+/i, "").trim();

  if (looksLikeTmdbToken(normalizedCredential)) {
    options.headers.Authorization = `Bearer ${normalizedCredential}`;
  } else {
    url.searchParams.set("api_key", normalizedCredential);
  }

  const response = await fetch(url, options);
  const payload = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(payload.status_message || `HTTP ${response.status}`);
  }

  return Array.isArray(payload.results) ? payload.results : [];
}

function looksLikeTmdbToken(value) {
  return value.startsWith("ey") && value.split(".").length === 3;
}

function renderSearchResults(movies) {
  elements.searchResults.innerHTML = "";

  movies.forEach((movie) => {
    const button = document.createElement("button");
    button.className = "result-card";
    button.type = "button";
    button.dataset.uid = movie.uid;
    button.innerHTML = `
      <img src="${escapeAttribute(movie.posterUrl)}" alt="${escapeAttribute(movie.title)} 海报" loading="lazy">
      <span class="result-title" title="${escapeAttribute(movie.title)}">${escapeHtml(movie.title)}</span>
      <span class="result-year">${escapeHtml(movie.year || "年份未知")}</span>
    `;

    button.addEventListener("click", () => {
      selectedSearchMovie = movie;
      document.querySelectorAll(".result-card").forEach((card) => {
        card.classList.toggle("is-selected", card.dataset.uid === movie.uid);
      });
      elements.confirmSearchButton.classList.remove("is-hidden");
    });

    elements.searchResults.append(button);
  });
}

function addSelectedSearchMovie() {
  if (!selectedSearchMovie) {
    setSearchStatus("请先选择一个搜索结果。");
    return;
  }

  if (state.movies[selectedSearchMovie.uid]) {
    setSearchStatus("这部电影已经添加过了。");
    return;
  }

  state.movies[selectedSearchMovie.uid] = selectedSearchMovie;
  state.columns.unranked.push(selectedSearchMovie.uid);
  saveState();
  renderBoard();

  setSearchStatus("已添加到待排名。");
  selectedSearchMovie = null;
  elements.confirmSearchButton.classList.add("is-hidden");
  document.querySelectorAll(".result-card").forEach((card) => card.classList.remove("is-selected"));
}

function renderBoard() {
  document.querySelectorAll(".poster-lane").forEach((lane) => {
    const tier = lane.dataset.tier;
    lane.innerHTML = "";

    state.columns[tier].forEach((movieId) => {
      const movie = state.movies[movieId];
      if (movie) {
        lane.append(createPosterCard(movie));
      }
    });
  });
}

function createPosterCard(movie) {
  const card = document.createElement("article");
  card.className = "poster-card";
  card.draggable = true;
  card.dataset.uid = movie.uid;
  card.title = movie.year ? `${movie.title} (${movie.year})` : movie.title;
  card.innerHTML = `
    <img src="${escapeAttribute(movie.posterUrl)}" alt="${escapeAttribute(movie.title)} 海报" draggable="false">
    <span class="poster-title">${escapeHtml(movie.title)}</span>
  `;

  card.addEventListener("dragstart", (event) => {
    draggedMovieId = movie.uid;
    card.classList.add("is-dragging");
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", movie.uid);
  });

  card.addEventListener("dragend", () => {
    draggedMovieId = null;
    card.classList.remove("is-dragging");
    document.querySelectorAll(".poster-lane").forEach((lane) => lane.classList.remove("is-over"));
    elements.deleteZone.classList.remove("is-active");
  });

  return card;
}

function handleLaneDragOver(event) {
  if (!draggedMovieId) {
    return;
  }

  event.preventDefault();
  event.currentTarget.classList.add("is-over");
  event.dataTransfer.dropEffect = "move";
}

function handleLaneDragLeave(event) {
  if (!event.currentTarget.contains(event.relatedTarget)) {
    event.currentTarget.classList.remove("is-over");
  }
}

function handleLaneDrop(event) {
  event.preventDefault();

  const lane = event.currentTarget;
  lane.classList.remove("is-over");

  const movieId = event.dataTransfer.getData("text/plain") || draggedMovieId;
  if (!movieId || !state.movies[movieId]) {
    return;
  }

  const targetColumn = lane.dataset.tier;
  const targetIndex = getDropIndex(lane, event.clientX, event.clientY);

  moveMovie(movieId, targetColumn, targetIndex);
}

function getDropIndex(lane, clientX, clientY) {
  const cards = [...lane.querySelectorAll(".poster-card:not(.is-dragging)")];

  if (!cards.length) {
    return 0;
  }

  const closest = cards.reduce(
    (best, card, index) => {
      const rect = card.getBoundingClientRect();
      const centerX = rect.left + rect.width / 2;
      const centerY = rect.top + rect.height / 2;
      const distance = Math.hypot(clientX - centerX, clientY - centerY);

      return distance < best.distance ? { distance, card, index, rect } : best;
    },
    { distance: Number.POSITIVE_INFINITY, card: null, index: 0, rect: null },
  );

  const isAfter = clientY > closest.rect.top + closest.rect.height / 2 || clientX > closest.rect.left + closest.rect.width / 2;
  return closest.index + (isAfter ? 1 : 0);
}

function moveMovie(movieId, targetColumn, targetIndex) {
  columns.forEach((column) => {
    state.columns[column] = state.columns[column].filter((id) => id !== movieId);
  });

  const safeIndex = Math.max(0, Math.min(targetIndex, state.columns[targetColumn].length));
  state.columns[targetColumn].splice(safeIndex, 0, movieId);
  saveState();
  renderBoard();
}

function removeMovie(movieId) {
  removeMovieFromMemory(movieId);
  saveState();
  renderBoard();
}

function removeMovieFromMemory(movieId) {
  columns.forEach((column) => {
    state.columns[column] = state.columns[column].filter((id) => id !== movieId);
  });

  delete state.movies[movieId];
}

async function exportRankImage() {
  const movieCount = exportColumns.reduce((total, column) => total + state.columns[column].length, 0);

  if (!movieCount) {
    setExportStatus("还没有电影可以导出。");
    return;
  }

  elements.exportImageButton.disabled = true;
  setExportStatus("正在生成图片...");

  try {
    const blob = await createRankImageBlob(movieCount);
    downloadBlob(blob, `movie-ranking-${formatExportDate(new Date())}.png`);
    setExportStatus("已导出 PNG 图片。");
  } catch (error) {
    setExportStatus(`导出失败：${error.message}`);
  } finally {
    elements.exportImageButton.disabled = false;
  }
}

async function createRankImageBlob(movieCount) {
  const config = exportConfig;
  const laneWidth = config.width - config.margin * 2 - config.labelWidth;
  const posterBlockHeight = config.posterHeight + config.titleHeight;
  const perLine = Math.max(
    1,
    Math.floor((laneWidth - config.lanePadding * 2 + config.posterGap) / (config.posterWidth + config.posterGap)),
  );
  const rowLayouts = exportColumns.map((column) => {
    const lines = Math.max(1, Math.ceil(state.columns[column].length / perLine));
    const height = Math.max(
      config.rowMinHeight,
      config.lanePadding * 2 + lines * posterBlockHeight + Math.max(0, lines - 1) * config.posterGap,
    );

    return { column, height, lines };
  });
  const rowsHeight = rowLayouts.reduce((total, row) => total + row.height, 0);
  const canvasHeight = Math.ceil(
    config.margin + config.headerHeight + rowsHeight + config.rowGap * (rowLayouts.length - 1) + config.footerHeight,
  );
  const pixelRatio = 2;
  const canvas = document.createElement("canvas");
  canvas.width = config.width * pixelRatio;
  canvas.height = canvasHeight * pixelRatio;

  const context = canvas.getContext("2d");
  context.scale(pixelRatio, pixelRatio);
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, config.width, canvasHeight);

  drawExportHeader(context, movieCount);

  const imageCache = await loadExportImages();
  let y = config.margin + config.headerHeight;

  rowLayouts.forEach((row) => {
    drawExportRow(context, row, y, perLine, imageCache);
    y += row.height + config.rowGap;
  });

  drawExportFooter(context, canvasHeight);

  return canvasToBlob(canvas);
}

function drawExportHeader(context, movieCount) {
  const config = exportConfig;
  context.fillStyle = "#74726c";
  context.font = exportFont("600", 18);
  context.textAlign = "left";
  context.textBaseline = "alphabetic";
  context.fillText(`${movieCount} 部电影 · ${new Date().toLocaleDateString("zh-CN")}`, config.margin, config.margin + 34);
}

function drawExportRow(context, row, y, perLine, imageCache) {
  const config = exportConfig;
  const rowWidth = config.width - config.margin * 2;
  const labelX = config.margin;
  const laneX = labelX + config.labelWidth;
  const movies = state.columns[row.column].map((id) => state.movies[id]).filter(Boolean);

  drawRoundedRect(context, labelX, y, rowWidth, row.height, 8, "#ffffff", "#e8e2d8");

  context.save();
  roundedRectPath(context, labelX, y, rowWidth, row.height, 8);
  context.clip();
  context.fillStyle = tierColors[row.column];
  context.fillRect(labelX, y, config.labelWidth, row.height);
  context.restore();
  drawRoundedRect(context, labelX, y, rowWidth, row.height, 8, null, "#e8e2d8");

  drawCenteredLabel(context, tierLabels[row.column], labelX, y, config.labelWidth, row.height);

  if (!movies.length) {
    drawEmptyExportLane(context, laneX, y, row.height);
    return;
  }

  movies.forEach((movie, index) => {
    const columnIndex = index % perLine;
    const lineIndex = Math.floor(index / perLine);
    const x = laneX + config.lanePadding + columnIndex * (config.posterWidth + config.posterGap);
    const posterY = y + config.lanePadding + lineIndex * (config.posterHeight + config.titleHeight + config.posterGap);
    drawExportPoster(context, movie, imageCache.get(movie.uid), x, posterY);
  });
}

function drawExportPoster(context, movie, image, x, y) {
  const config = exportConfig;

  context.save();
  context.shadowColor = "rgba(35, 30, 24, 0.14)";
  context.shadowBlur = 12;
  context.shadowOffsetY = 5;
  drawRoundedRect(context, x, y, config.posterWidth, config.posterHeight, 7, "#eee9df", null);
  context.restore();

  if (image) {
    drawCoverImage(context, image, x, y, config.posterWidth, config.posterHeight, 7);
  } else {
    drawPosterPlaceholder(context, x, y);
  }

  context.fillStyle = "#33383d";
  context.font = exportFont("700", 15);
  context.textAlign = "center";
  context.textBaseline = "alphabetic";
  drawWrappedText(context, movie.title, x, y + config.posterHeight + 16, config.posterWidth, 18, 2, "center");
}

function drawEmptyExportLane(context, laneX, y, rowHeight) {
  const config = exportConfig;
  const x = laneX + config.lanePadding;
  const boxY = y + (rowHeight - config.posterHeight) / 2;

  context.save();
  context.setLineDash([8, 8]);
  drawRoundedRect(context, x, boxY, config.posterWidth, config.posterHeight, 7, "#ffffff", "#d7ccbf");
  context.restore();

  context.fillStyle = "#8a9488";
  context.font = exportFont("700", 15);
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText("空", x + config.posterWidth / 2, boxY + config.posterHeight / 2);
}

function drawPosterPlaceholder(context, x, y) {
  const config = exportConfig;
  drawRoundedRect(context, x, y, config.posterWidth, config.posterHeight, 7, "#eee9df", null);
  context.fillStyle = "#8a9488";
  context.font = exportFont("700", 15);
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText("海报", x + config.posterWidth / 2, y + config.posterHeight / 2 - 10);
  context.fillText("无法导出", x + config.posterWidth / 2, y + config.posterHeight / 2 + 14);
}

function drawExportFooter(context, canvasHeight) {
  const config = exportConfig;
  context.fillStyle = "#74726c";
  context.font = exportFont("500", 14);
  context.textAlign = "left";
  context.textBaseline = "alphabetic";
  context.fillText("在线搜索结果来自 TMDB。本工具未获得 TMDB 认可或认证。", config.margin, canvasHeight - 24);
}

async function loadExportImages() {
  const entries = await Promise.all(
    Object.values(state.movies).map(async (movie) => [movie.uid, await loadCanvasImage(movie.posterUrl)]),
  );

  return new Map(entries);
}

function loadCanvasImage(src) {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null);
      return;
    }

    const image = new Image();
    if (!src.startsWith("data:")) {
      image.crossOrigin = "anonymous";
    }
    image.addEventListener("load", () => resolve(image));
    image.addEventListener("error", () => resolve(null));
    image.src = src;
  });
}

function drawCoverImage(context, image, x, y, width, height, radius) {
  const imageWidth = image.naturalWidth || image.width;
  const imageHeight = image.naturalHeight || image.height;
  const sourceRatio = imageWidth / imageHeight;
  const targetRatio = width / height;
  let sourceX = 0;
  let sourceY = 0;
  let sourceWidth = imageWidth;
  let sourceHeight = imageHeight;

  if (sourceRatio > targetRatio) {
    sourceWidth = imageHeight * targetRatio;
    sourceX = (imageWidth - sourceWidth) / 2;
  } else {
    sourceHeight = imageWidth / targetRatio;
    sourceY = (imageHeight - sourceHeight) / 2;
  }

  context.save();
  roundedRectPath(context, x, y, width, height, radius);
  context.clip();
  context.drawImage(image, sourceX, sourceY, sourceWidth, sourceHeight, x, y, width, height);
  context.restore();
}

function drawCenteredLabel(context, label, x, y, width, height) {
  context.fillStyle = "#242424";
  context.font = exportFont("900", 28);
  context.textAlign = "center";
  context.textBaseline = "middle";

  const lines = getWrappedLines(context, label, width - 28, 2);
  const lineHeight = 34;
  const startY = y + height / 2 - ((lines.length - 1) * lineHeight) / 2;

  lines.forEach((line, index) => {
    context.fillText(line, x + width / 2, startY + index * lineHeight);
  });
}

function drawWrappedText(context, text, x, y, maxWidth, lineHeight, maxLines, align) {
  const lines = getWrappedLines(context, text, maxWidth, maxLines);
  const drawX = align === "center" ? x + maxWidth / 2 : x;

  lines.forEach((line, index) => {
    context.fillText(line, drawX, y + index * lineHeight);
  });
}

function getWrappedLines(context, text, maxWidth, maxLines) {
  const chars = Array.from(String(text || ""));
  const lines = [];
  let line = "";

  for (let index = 0; index < chars.length; index += 1) {
    const testLine = `${line}${chars[index]}`;
    if (context.measureText(testLine).width <= maxWidth || !line) {
      line = testLine;
      continue;
    }

    lines.push(line);
    line = chars[index];

    if (lines.length === maxLines) {
      break;
    }
  }

  if (line && lines.length < maxLines) {
    lines.push(line);
  }

  if (lines.length === maxLines && lines.join("").length < chars.length) {
    lines[maxLines - 1] = trimTextToWidth(context, `${lines[maxLines - 1]}...`, maxWidth);
  }

  return lines.length ? lines : [""];
}

function trimTextToWidth(context, text, maxWidth) {
  const chars = Array.from(text);

  while (chars.length > 1 && context.measureText(chars.join("")).width > maxWidth) {
    chars.splice(chars.length - 4, 1);
  }

  return chars.join("");
}

function drawRoundedRect(context, x, y, width, height, radius, fillStyle, strokeStyle) {
  roundedRectPath(context, x, y, width, height, radius);

  if (fillStyle) {
    context.fillStyle = fillStyle;
    context.fill();
  }

  if (strokeStyle) {
    context.strokeStyle = strokeStyle;
    context.lineWidth = 1;
    context.stroke();
  }
}

function roundedRectPath(context, x, y, width, height, radius) {
  const safeRadius = Math.min(radius, width / 2, height / 2);
  context.beginPath();
  context.moveTo(x + safeRadius, y);
  context.lineTo(x + width - safeRadius, y);
  context.quadraticCurveTo(x + width, y, x + width, y + safeRadius);
  context.lineTo(x + width, y + height - safeRadius);
  context.quadraticCurveTo(x + width, y + height, x + width - safeRadius, y + height);
  context.lineTo(x + safeRadius, y + height);
  context.quadraticCurveTo(x, y + height, x, y + height - safeRadius);
  context.lineTo(x, y + safeRadius);
  context.quadraticCurveTo(x, y, x + safeRadius, y);
  context.closePath();
}

function canvasToBlob(canvas) {
  return new Promise((resolve, reject) => {
    try {
      canvas.toBlob((blob) => {
        if (blob) {
          resolve(blob);
          return;
        }

        reject(new Error("浏览器没有生成图片。"));
      }, "image/png");
    } catch {
      reject(new Error("部分海报无法写入图片，请改用本地上传海报后再导出。"));
    }
  });
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 500);
}

function formatExportDate(date) {
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(
    date.getMinutes(),
  )}`;
}

function exportFont(weight, size) {
  return `${weight} ${size}px "Microsoft YaHei", "PingFang SC", "Segoe UI", Arial, sans-serif`;
}

function clearAllMovies() {
  const count = Object.keys(state.movies).length;
  if (!count) {
    return;
  }

  const confirmed = window.confirm("确定要清空全部电影吗？这个操作不能撤销。");
  if (!confirmed) {
    return;
  }

  state.movies = {};
  state.columns = Object.fromEntries(columns.map((column) => [column, []]));
  saveState();
  renderBoard();
  setUploadStatus("");
  setSearchStatus("");
  setExportStatus("");
}

function setUploadStatus(message) {
  elements.uploadStatus.textContent = message;
}

function setSearchStatus(message) {
  elements.searchStatus.textContent = message;
}

function setExportStatus(message) {
  elements.exportStatus.textContent = message;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function escapeAttribute(value) {
  return escapeHtml(value).replaceAll("`", "&#096;");
}
