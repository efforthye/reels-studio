import type { ReelScript } from "../src/core/schema";
import povStudioSample from "../examples/pov-studio-sample.json";
import inThisTownMayor from "../examples/in-this-town-mayor.json";
import inThisTownBoss from "../examples/in-this-town-boss.json";
import aiNewsSample from "../examples/ai-news-sample.json";

export interface StudioExample {
  id: string;
  /** Repo-relative path used by the CLI copy commands. */
  file: string;
  label: string;
  blurb: string;
  templateId: string;
  script: ReelScript;
}

export const STUDIO_EXAMPLES: StudioExample[] = [
  {
    id: "pov-studio-sample",
    file: "examples/pov-studio-sample.json",
    label: "POV Studio — '이 마을 이장님' 릴스",
    blurb: "책상룸 + NLE 에디터 + 댓글 'STUDIO' CTA",
    templateId: "pov-studio",
    script: povStudioSample as unknown as ReelScript,
  },
  {
    id: "in-this-town-mayor",
    file: "examples/in-this-town-mayor.json",
    label: "In This Town — 고양이 이장님",
    blurb: "이 마을 이장님은 우리 집 고양이임 (12월 밈 공식)",
    templateId: "in-this-town",
    script: inThisTownMayor as unknown as ReelScript,
  },
  {
    id: "in-this-town-boss",
    file: "examples/in-this-town-boss.json",
    label: "In This Town — 팀장님 이장님",
    blurb: "회의 5분 넘으면 마을 종이 울림",
    templateId: "in-this-town",
    script: inThisTownBoss as unknown as ReelScript,
  },
  {
    id: "ai-news-sample",
    file: "examples/ai-news-sample.json",
    label: "AI News Breakdown — 데모",
    blurb: "키네틱 카드 · 불릿 · 스탯",
    templateId: "ai-news",
    script: aiNewsSample as unknown as ReelScript,
  },
];

export function getExample(id: string): StudioExample | undefined {
  return STUDIO_EXAMPLES.find((example) => example.id === id);
}
