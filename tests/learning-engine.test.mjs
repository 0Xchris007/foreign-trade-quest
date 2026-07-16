import test from "node:test";
import assert from "node:assert/strict";
import {
  createBackup,
  createDefaultState,
  getStageProgress,
  isStageUnlocked,
  migrateState,
  restoreBackup,
  validateCourse,
} from "../src/learning-engine.js";

const course = {
  id: "test-course",
  version: "1.0.0",
  locale: "zh-CN",
  title: "测试课程",
  stages: [
    {
      id: "stage-1",
      title: "第一关",
      summary: "测试摘要",
      outputTitle: "测试产出",
      outputTemplate: "请填写你的测试产出内容",
      tasks: [
        { id: "task-a", title: "任务 A", detail: "完成 A" },
        { id: "task-b", title: "任务 B", detail: "完成 B" },
      ],
      quiz: { question: "正确答案？", options: ["A", "B"], answer: 1 },
      unlockRule: { taskPercent: 50, quizRequired: true, artifactRequired: true, minimumArtifactCharacters: 20 },
    },
    {
      id: "stage-2",
      title: "第二关",
      summary: "测试摘要",
      outputTitle: "测试产出",
      outputTemplate: "请填写第二关测试产出",
      tasks: [{ id: "task-c", title: "任务 C", detail: "完成 C" }],
      quiz: { question: "正确答案？", options: ["A", "B"], answer: 0 },
    },
  ],
};

test("valid course passes validation", () => {
  assert.deepEqual(validateCourse(course), []);
});

test("stage requires task, quiz and artifact evidence", () => {
  const state = createDefaultState(course);
  state.tasks["stage-1.task-a"] = true;
  assert.equal(getStageProgress(course.stages[0], state).passed, false);

  state.quiz["stage-1"] = 1;
  state.notes["stage-1"] = "这是一个已经完成并且可以接受检查的测试产出内容。";
  assert.equal(getStageProgress(course.stages[0], state).passed, true);
  assert.equal(isStageUnlocked(course.stages, 1, state), true);
});

test("backup restores versioned state", () => {
  const state = createDefaultState(course);
  state.profile.product = "太阳能壁灯";
  const restored = restoreBackup(createBackup(course, state), course);
  assert.equal(restored.profile.product, "太阳能壁灯");
  assert.equal(restored.courseVersion, course.version);
});

test("legacy task indexes and passed quiz are migrated", () => {
  const legacy = {
    activeStage: "stage-1",
    tasks: { "stage-1.0": true },
    notes: {},
    quiz: { "stage-1": 0 },
    assets: { product: [], market: [], customer: [] },
  };
  const migrated = migrateState(legacy, course);
  assert.equal(migrated.tasks["stage-1.task-a"], true);
  assert.equal(migrated.quiz["stage-1"], 1);
});
