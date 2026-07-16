export const CURRENT_SCHEMA_VERSION = 2;

export function validateCourse(course) {
  const errors = [];

  if (!course || typeof course !== "object") {
    return ["课程内容必须是一个对象"];
  }

  ["id", "version", "locale", "title"].forEach((field) => {
    if (!course[field]) errors.push(`课程缺少字段：${field}`);
  });

  if (!Array.isArray(course.stages) || course.stages.length === 0) {
    errors.push("课程至少需要一个关卡");
    return errors;
  }

  const stageIds = new Set();
  course.stages.forEach((stage, stageIndex) => {
    const label = `第 ${stageIndex + 1} 关`;
    ["id", "title", "summary", "outputTitle", "outputTemplate"].forEach((field) => {
      if (!stage[field]) errors.push(`${label}缺少字段：${field}`);
    });

    if (stageIds.has(stage.id)) errors.push(`${label}的 id 重复：${stage.id}`);
    stageIds.add(stage.id);

    if (!Array.isArray(stage.tasks) || stage.tasks.length === 0) {
      errors.push(`${label}至少需要一个任务`);
    }

    if (!stage.quiz?.question || !Array.isArray(stage.quiz.options) || stage.quiz.options.length < 2) {
      errors.push(`${label}的测验配置不完整`);
    } else if (!Number.isInteger(stage.quiz.answer) || !stage.quiz.options[stage.quiz.answer]) {
      errors.push(`${label}的测验正确答案无效`);
    }
  });

  return errors;
}

export function createDefaultState(course) {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    courseId: course.id,
    courseVersion: course.version,
    activeStage: course.stages[0].id,
    profile: {
      goal: "",
      dailyMinutes: 30,
      product: "",
      market: "",
      customerType: "",
      completedAt: null,
    },
    tasks: {},
    notes: {},
    quiz: {},
    assets: { product: [], market: [], customer: [] },
  };
}

export function migrateState(rawState, course) {
  const next = createDefaultState(course);
  if (!rawState || typeof rawState !== "object") return next;

  next.activeStage = course.stages.some((stage) => stage.id === rawState.activeStage)
    ? rawState.activeStage
    : next.activeStage;
  const legacyState = rawState.schemaVersion !== CURRENT_SCHEMA_VERSION;
  next.tasks = { ...safeObject(rawState.tasks) };
  next.notes = safeObject(rawState.notes);
  next.quiz = legacyState ? {} : safeObject(rawState.quiz);
  next.assets = {
    product: safeArray(rawState.assets?.product),
    market: safeArray(rawState.assets?.market),
    customer: safeArray(rawState.assets?.customer),
  };
  next.profile = {
    ...next.profile,
    ...safeObject(rawState.profile),
  };

  if (legacyState) {
    course.stages.forEach((stage) => {
      stage.tasks.forEach((task, index) => {
        if (rawState.tasks?.[`${stage.id}.${index}`]) {
          next.tasks[`${stage.id}.${task.id || index}`] = true;
        }
      });

      if (rawState.quiz?.[stage.id] === 0) {
        next.quiz[stage.id] = stage.quiz.answer;
      }
    });
  }

  next.schemaVersion = CURRENT_SCHEMA_VERSION;
  next.courseId = course.id;
  next.courseVersion = course.version;
  return next;
}

export function getStageProgress(stage, state) {
  const completedTasks = stage.tasks.filter((task, index) => {
    const taskId = task.id || index;
    return Boolean(state.tasks[`${stage.id}.${taskId}`]);
  }).length;
  const taskTotal = stage.tasks.length;
  const taskPercent = taskTotal ? Math.round((completedTasks / taskTotal) * 100) : 0;
  const quizPassed = state.quiz[stage.id] === stage.quiz.answer;
  const note = String(state.notes[stage.id] || "").trim();
  const template = String(stage.outputTemplate || "").trim();
  const minimumLength = stage.unlockRule?.minimumArtifactCharacters || 40;
  const artifactCompleted = note !== template && note.length >= minimumLength;
  const requiredTaskPercent = stage.unlockRule?.taskPercent ?? 75;

  const requirements = {
    tasks: taskPercent >= requiredTaskPercent,
    quiz: stage.unlockRule?.quizRequired === false || quizPassed,
    artifact: stage.unlockRule?.artifactRequired === false || artifactCompleted,
  };

  const percent = Math.round(
    taskPercent * 0.5 + (quizPassed ? 20 : 0) + (artifactCompleted ? 30 : 0),
  );

  return {
    completedTasks,
    taskTotal,
    taskPercent,
    quizPassed,
    artifactCompleted,
    requiredTaskPercent,
    requirements,
    passed: Object.values(requirements).every(Boolean),
    percent,
  };
}

export function isStageUnlocked(stages, index, state) {
  if (index === 0) return true;
  return getStageProgress(stages[index - 1], state).passed;
}

export function getOverallStats(course, state) {
  const totalTasks = course.stages.reduce((sum, stage) => sum + stage.tasks.length, 0);
  const completedTasks = course.stages.reduce(
    (sum, stage) => sum + getStageProgress(stage, state).completedTasks,
    0,
  );
  const passedStages = course.stages.filter((stage) => getStageProgress(stage, state).passed).length;
  const mastery = Math.round(
    course.stages.reduce((sum, stage) => sum + getStageProgress(stage, state).percent, 0) /
      course.stages.length,
  );

  return { totalTasks, completedTasks, passedStages, mastery };
}

export function createBackup(course, state) {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    course: { id: course.id, version: course.version },
    data: migrateState(state, course),
  };
}

export function restoreBackup(backup, course) {
  if (!backup || typeof backup !== "object") throw new Error("备份文件格式无效");
  if (backup.course?.id && backup.course.id !== course.id) {
    throw new Error(`该备份属于其他课程：${backup.course.id}`);
  }

  const source = backup.data || backup;
  return migrateState(source, course);
}

function safeObject(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

function safeArray(value) {
  return Array.isArray(value) ? value : [];
}
