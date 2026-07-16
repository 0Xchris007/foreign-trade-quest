import {
  createBackup,
  getOverallStats,
  getStageProgress,
  isStageUnlocked,
  migrateState,
  restoreBackup,
  validateCourse,
} from "./src/learning-engine.js";

const coursePath = "./content-packs/foreign-trade-beginner/course.json";
const storageKey = "questLearningEngine.v2";
const legacyStorageKey = "foreignTradeQuest.v1";

let course;
let state;
let activeStage;
let activeTool = "product";
let toastTimer;

const els = {
  levelNav: document.querySelector("#levelNav"),
  focusTitle: document.querySelector("#focusTitle"),
  focusMeta: document.querySelector("#focusMeta"),
  coursePackName: document.querySelector("#coursePackName"),
  totalProgress: document.querySelector("#totalProgress"),
  doneTasks: document.querySelector("#doneTasks"),
  rankName: document.querySelector("#rankName"),
  stageWindow: document.querySelector("#stageWindow"),
  stageTitle: document.querySelector("#stageTitle"),
  stageBadge: document.querySelector("#stageBadge"),
  stageSummary: document.querySelector("#stageSummary"),
  stageProgressBar: document.querySelector("#stageProgressBar"),
  stagePassState: document.querySelector("#stagePassState"),
  requirementList: document.querySelector("#requirementList"),
  taskList: document.querySelector("#taskList"),
  outputTitle: document.querySelector("#outputTitle"),
  outputNote: document.querySelector("#outputNote"),
  quizQuestion: document.querySelector("#quizQuestion"),
  quizOptions: document.querySelector("#quizOptions"),
  quizState: document.querySelector("#quizState"),
  quizFeedback: document.querySelector("#quizFeedback"),
  toolBody: document.querySelector("#toolBody"),
  setupDialog: document.querySelector("#setupDialog"),
  setupForm: document.querySelector("#setupForm"),
  setupGoal: document.querySelector("#setupGoal"),
  setupMinutes: document.querySelector("#setupMinutes"),
  setupProduct: document.querySelector("#setupProduct"),
  setupMarket: document.querySelector("#setupMarket"),
  setupCustomerType: document.querySelector("#setupCustomerType"),
  importInput: document.querySelector("#importInput"),
  toast: document.querySelector("#toast"),
  appError: document.querySelector("#appError"),
};

async function init() {
  try {
    const response = await fetch(coursePath);
    if (!response.ok) throw new Error(`课程内容加载失败（${response.status}）`);
    course = await response.json();

    const validationErrors = validateCourse(course);
    if (validationErrors.length) throw new Error(validationErrors.join("；"));

    state = loadState();
    activeStage = state.activeStage || course.stages[0].id;
    configureCourseUI();
    bindEvents();
    render();

    if (!state.profile.completedAt) openSetup();
  } catch (error) {
    showAppError(error);
  }
}

function loadState() {
  const current = parseStoredState(storageKey);
  if (current) return migrateState(current, course);

  const legacy = parseStoredState(legacyStorageKey);
  const migrated = migrateState(legacy, course);
  localStorage.setItem(storageKey, JSON.stringify(migrated));
  return migrated;
}

function parseStoredState(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    localStorage.removeItem(key);
    return null;
  }
}

function saveState() {
  state.activeStage = activeStage;
  state.courseVersion = course.version;
  localStorage.setItem(storageKey, JSON.stringify(state));
}

function stageById(id) {
  return course.stages.find((stage) => stage.id === id) || course.stages[0];
}

function configureCourseUI() {
  document.title = `${course.title} · 闯关学习`;
  document.querySelector("#brandTitle").textContent = course.title;
  document.querySelector("#brandSubtitle").textContent = course.subtitle;
  els.coursePackName.textContent = `${course.title} v${course.version}`;

  fillSelect(els.setupGoal, course.onboarding.goals, "选择学习目标");
  fillSelect(els.setupMinutes, course.onboarding.dailyMinutes, null, (value) => `${value} 分钟`);
  fillSelect(els.setupCustomerType, course.onboarding.customerTypes, "选择客户类型");
}

function fillSelect(select, values, placeholder, format = (value) => value) {
  select.innerHTML = "";
  if (placeholder) {
    const option = document.createElement("option");
    option.value = "";
    option.textContent = placeholder;
    select.appendChild(option);
  }
  values.forEach((value) => {
    const option = document.createElement("option");
    option.value = String(value);
    option.textContent = format(value);
    select.appendChild(option);
  });
}

function render() {
  renderNav();
  renderStage();
  renderStats();
  renderTool();
  if (window.lucide) window.lucide.createIcons();
}

function renderNav() {
  els.levelNav.innerHTML = "";
  course.stages.forEach((stage, index) => {
    const unlocked = isStageUnlocked(course.stages, index, state);
    const progress = getStageProgress(stage, state);
    const button = document.createElement("button");
    button.type = "button";
    button.className = `level-button ${stage.id === activeStage ? "active" : ""} ${
      unlocked ? "" : "locked"
    } ${progress.passed ? "passed" : ""}`;
    button.disabled = !unlocked;
    button.innerHTML = `
      <span class="level-index">${progress.passed ? '<i data-lucide="check"></i>' : index + 1}</span>
      <span>
        <span class="level-title">${escapeHtml(stage.title)}</span>
        <span class="level-meta">${escapeHtml(stage.window)} · ${progress.percent}%</span>
      </span>
      <i data-lucide="${unlocked ? "chevron-right" : "lock"}"></i>
    `;
    button.addEventListener("click", () => {
      activeStage = stage.id;
      saveState();
      render();
    });
    els.levelNav.appendChild(button);
  });
}

function renderStage() {
  const stage = stageById(activeStage);
  const stageIndex = course.stages.findIndex((item) => item.id === stage.id);
  const progress = getStageProgress(stage, state);
  const personalizedFocus = state.profile.product
    ? `${stage.focus} · 当前产品：${state.profile.product}`
    : stage.focus;

  els.focusTitle.textContent = stage.title;
  els.focusMeta.textContent = personalizedFocus;
  els.stageWindow.textContent = stage.window;
  els.stageTitle.textContent = stage.title;
  els.stageBadge.textContent = `第 ${stageIndex + 1} 关`;
  els.stageSummary.textContent = stage.summary;
  els.stageProgressBar.style.width = `${progress.percent}%`;
  els.stagePassState.textContent = progress.passed ? "已通关" : "进行中";
  els.stagePassState.className = `badge ${progress.passed ? "" : "muted"}`;
  els.outputTitle.textContent = stage.outputTitle;
  els.outputNote.value = state.notes[stage.id] ?? stage.outputTemplate;
  els.quizQuestion.textContent = stage.quiz.question;

  renderRequirements(stage, progress);
  renderTasks(stage);
  renderQuiz(stage);
}

function renderRequirements(stage, progress) {
  const items = [
    {
      label: `任务达到 ${progress.requiredTaskPercent}%`,
      detail: `${progress.completedTasks}/${progress.taskTotal}`,
      done: progress.requirements.tasks,
    },
    { label: "完成本关产出", detail: stage.outputTitle, done: progress.requirements.artifact },
    { label: "通过关卡小测", detail: progress.quizPassed ? "已通过" : "待通过", done: progress.requirements.quiz },
  ];

  els.requirementList.innerHTML = items
    .map(
      (item) => `
        <div class="requirement-item ${item.done ? "done" : ""}">
          <i data-lucide="${item.done ? "circle-check" : "circle"}"></i>
          <span><strong>${escapeHtml(item.label)}</strong><small>${escapeHtml(item.detail)}</small></span>
        </div>
      `,
    )
    .join("");
}

function renderTasks(stage) {
  els.taskList.innerHTML = "";
  stage.tasks.forEach((task, index) => {
    const taskId = task.id || index;
    const key = `${stage.id}.${taskId}`;
    const label = document.createElement("label");
    label.className = "task-item";
    label.innerHTML = `
      <input type="checkbox" ${state.tasks[key] ? "checked" : ""} />
      <span>
        <strong>${escapeHtml(task.title)}</strong>
        <span>${escapeHtml(task.detail)}</span>
      </span>
    `;
    label.querySelector("input").addEventListener("change", (event) => {
      state.tasks[key] = event.target.checked;
      saveState();
      render();
    });
    els.taskList.appendChild(label);
  });
}

function renderQuiz(stage) {
  els.quizOptions.innerHTML = "";
  const selected = state.quiz[stage.id];
  stage.quiz.options.forEach((option, index) => {
    const button = document.createElement("button");
    const answered = selected !== undefined;
    button.type = "button";
    button.className = `quiz-option ${selected === index ? "selected" : ""} ${
      answered && index === stage.quiz.answer ? "correct" : ""
    } ${answered && selected === index && index !== stage.quiz.answer ? "wrong" : ""}`;
    button.textContent = option;
    button.addEventListener("click", () => {
      state.quiz[stage.id] = index;
      saveState();
      render();
    });
    els.quizOptions.appendChild(button);
  });

  if (selected === undefined) {
    els.quizState.textContent = "未作答";
    els.quizState.className = "badge muted";
    els.quizFeedback.textContent = "选择答案后，这里会解释判断依据。";
    els.quizFeedback.className = "quiz-feedback muted";
  } else if (selected === stage.quiz.answer) {
    els.quizState.textContent = "通过";
    els.quizState.className = "badge";
    els.quizFeedback.textContent = stage.quiz.correctExplanation;
    els.quizFeedback.className = "quiz-feedback correct";
  } else {
    els.quizState.textContent = "再想想";
    els.quizState.className = "badge muted";
    els.quizFeedback.textContent = stage.quiz.incorrectExplanation;
    els.quizFeedback.className = "quiz-feedback wrong";
  }
}

function renderStats() {
  const stats = getOverallStats(course, state);
  els.totalProgress.textContent = `${stats.mastery}%`;
  els.doneTasks.textContent = `${stats.completedTasks}/${stats.totalTasks}`;
  els.rankName.textContent =
    stats.passedStages >= course.stages.length
      ? "系统操盘手"
      : stats.passedStages >= 3
        ? "成交推进者"
        : stats.passedStages >= 1
          ? "产品侦察员"
          : "新手上路";
}

function renderTool() {
  const schema = course.toolSchemas[activeTool];
  const items = state.assets[activeTool] || [];
  els.toolBody.innerHTML = `
    <form class="tool-form" id="toolForm">
      ${schema.labels.map((label) => `<input aria-label="${label}" placeholder="${label}" />`).join("")}
      <button class="primary-button" type="submit"><i data-lucide="plus"></i><span>添加</span></button>
    </form>
    <div class="asset-list">
      ${
        items.length
          ? items
              .map(
                (item, index) => `
          <div class="asset-row">
            <strong>${escapeHtml(item[0])}</strong>
            <span>${escapeHtml(item[1])}</span>
            <span>${escapeHtml(item[2])}</span>
            <button class="icon-button compact" type="button" data-remove="${index}" aria-label="删除记录" title="删除记录">
              <i data-lucide="trash-2"></i>
            </button>
          </div>
        `,
              )
              .join("")
          : `<p class="stage-summary">${escapeHtml(schema.empty)}</p>`
      }
    </div>
  `;

  document.querySelector("#toolForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const values = [...event.currentTarget.querySelectorAll("input")].map((input) => input.value.trim());
    if (values.every((value) => !value)) return;
    state.assets[activeTool].push(values);
    saveState();
    render();
    showToast("记录已添加");
  });

  els.toolBody.querySelectorAll("[data-remove]").forEach((button) => {
    button.addEventListener("click", () => {
      state.assets[activeTool].splice(Number(button.dataset.remove), 1);
      saveState();
      render();
    });
  });
}

function bindEvents() {
  document.querySelectorAll(".tool-tab").forEach((button) => {
    button.addEventListener("click", () => {
      activeTool = button.dataset.tool;
      document.querySelectorAll(".tool-tab").forEach((tab) => tab.classList.remove("active"));
      button.classList.add("active");
      renderTool();
      if (window.lucide) window.lucide.createIcons();
    });
  });

  els.outputNote.addEventListener("input", () => {
    state.notes[activeStage] = els.outputNote.value;
    saveState();
    const stage = stageById(activeStage);
    const progress = getStageProgress(stage, state);
    els.stageProgressBar.style.width = `${progress.percent}%`;
    els.stagePassState.textContent = progress.passed ? "已通关" : "进行中";
    els.stagePassState.className = `badge ${progress.passed ? "" : "muted"}`;
    renderRequirements(stage, progress);
    renderNav();
    renderStats();
    if (window.lucide) window.lucide.createIcons();
  });

  document.querySelector("#copyOutputButton").addEventListener("click", async () => {
    await navigator.clipboard.writeText(els.outputNote.value);
    showToast("本关产出已复制");
  });

  document.querySelector("#exportButton").addEventListener("click", exportProgress);
  document.querySelector("#importButton").addEventListener("click", () => els.importInput.click());
  document.querySelector("#settingsButton").addEventListener("click", openSetup);
  document.querySelector("#resetButton").addEventListener("click", resetProgress);
  els.importInput.addEventListener("change", importProgress);
  els.setupForm.addEventListener("submit", saveProfile);
}

function openSetup() {
  els.setupGoal.value = state.profile.goal || "";
  els.setupMinutes.value = String(state.profile.dailyMinutes || 30);
  els.setupProduct.value = state.profile.product || "";
  els.setupMarket.value = state.profile.market || "";
  els.setupCustomerType.value = state.profile.customerType || "";
  if (typeof els.setupDialog.showModal === "function") els.setupDialog.showModal();
  else els.setupDialog.setAttribute("open", "");
}

function saveProfile(event) {
  event.preventDefault();
  state.profile = {
    goal: els.setupGoal.value,
    dailyMinutes: Number(els.setupMinutes.value),
    product: els.setupProduct.value.trim(),
    market: els.setupMarket.value.trim(),
    customerType: els.setupCustomerType.value,
    completedAt: state.profile.completedAt || new Date().toISOString(),
  };
  saveState();
  els.setupDialog.close();
  render();
  showToast("学习设置已保存");
}

function exportProgress() {
  const backup = createBackup(course, state);
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${course.id}-progress-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  URL.revokeObjectURL(url);
  showToast("学习备份已导出");
}

async function importProgress(event) {
  const file = event.target.files?.[0];
  event.target.value = "";
  if (!file) return;

  try {
    const backup = JSON.parse(await file.text());
    const restored = restoreBackup(backup, course);
    const summary = getOverallStats(course, restored);
    const confirmed = window.confirm(
      `将恢复 ${summary.completedTasks}/${summary.totalTasks} 个任务和 ${summary.passedStages} 个已通关关卡。继续吗？`,
    );
    if (!confirmed) return;

    state = restored;
    activeStage = state.activeStage;
    saveState();
    render();
    showToast("学习记录已恢复");
  } catch (error) {
    window.alert(`无法导入：${error.message}`);
  }
}

function resetProgress() {
  const confirmed = window.confirm("确定清空当前学习进度？建议先导出备份。");
  if (!confirmed) return;
  localStorage.removeItem(storageKey);
  state = migrateState(null, course);
  activeStage = course.stages[0].id;
  saveState();
  render();
  openSetup();
}

function showToast(message) {
  window.clearTimeout(toastTimer);
  els.toast.textContent = message;
  els.toast.classList.add("show");
  toastTimer = window.setTimeout(() => els.toast.classList.remove("show"), 2200);
}

function showAppError(error) {
  els.appError.hidden = false;
  els.appError.innerHTML = `
    <strong>课程暂时无法打开</strong>
    <span>${escapeHtml(error.message)}</span>
    <small>请通过本地服务器或 GitHub Pages 访问，并检查课程内容格式。</small>
  `;
}

function escapeHtml(value) {
  return String(value || "").replace(/[&<>"']/g, (char) => {
    return {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;",
    }[char];
  });
}

init();
