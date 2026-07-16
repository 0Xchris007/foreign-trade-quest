import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { validateCourse } from "../src/learning-engine.js";

const coursePath = resolve("content-packs/foreign-trade-beginner/course.json");
const course = JSON.parse(await readFile(coursePath, "utf8"));
const errors = validateCourse(course);

if (errors.length) {
  console.error("课程内容校验失败：");
  errors.forEach((error) => console.error(`- ${error}`));
  process.exitCode = 1;
} else {
  console.log(`课程内容校验通过：${course.title}，共 ${course.stages.length} 关。`);
}
