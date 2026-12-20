import type { ReelScript } from "../core/schema";
import inThisTownExample from "../../examples/in-this-town-mayor.json";
import aiNewsExample from "../../examples/ai-news-sample.json";
import povStudioExample from "../../examples/pov-studio-sample.json";
import { COMPOSITION_IDS } from "./ids";
import type { TemplateDefinition } from "./types";
import { InThisTown, calculateInThisTownMetadata } from "./in-this-town";
import { AiNews, calculateAiNewsMetadata } from "./ai-news";
import { PovStudio, calculatePovStudioMetadata } from "./pov-studio";

/**
 * Plugin registry — the single place where templates are wired into Remotion.
 *
 * To add a template:
 *   1. Create src/templates/<id>/index.tsx exporting a component + calculateMetadata.
 *   2. Add its composition id to src/templates/ids.ts.
 *   3. Add its example JSON under examples/.
 *   4. Append an entry to TEMPLATES below.
 */
export const TEMPLATES: TemplateDefinition[] = [
  {
    id: "in-this-town",
    compositionId: COMPOSITION_IDS["in-this-town"],
    displayName: "In This Town (블록 3D 마을)",
    description:
      "로블록스풍 블록 마을과 이장님이 등장하는 9:16 스토리 템플릿. SVG 아이소메트릭 렌더러로 GPU 없이 동작합니다.",
    examplePath: "examples/in-this-town-mayor.json",
    component: InThisTown,
    calculateMetadata: calculateInThisTownMetadata,
    defaultScript: inThisTownExample as unknown as ReelScript,
  },
  {
    id: "ai-news",
    compositionId: COMPOSITION_IDS["ai-news"],
    displayName: "AI News Breakdown (키네틱 카드)",
    description:
      "뉴스/스펙 분석용 키네틱 카드 템플릿. 헤드라인 단어 등장, 불릿 카드, 스탯 강조, 진행 바를 제공합니다.",
    examplePath: "examples/ai-news-sample.json",
    component: AiNews,
    calculateMetadata: calculateAiNewsMetadata,
    defaultScript: aiNewsExample as unknown as ReelScript,
  },
  {
    id: "pov-studio",
    compositionId: COMPOSITION_IDS["pov-studio"],
    displayName: "POV Studio (블록 책상룸 + NLE 에디터)",
    description:
      "블록 아바타가 책상에 앉은 코지 방 장면을 다크 NLE 멀티트랙 에디터 배경 안에 담고, 중앙 POV 오버레이 문구와 댓글 유도 CTA 필을 올리는 9:16 템플릿.",
    examplePath: "examples/pov-studio-sample.json",
    component: PovStudio,
    calculateMetadata: calculatePovStudioMetadata,
    defaultScript: povStudioExample as unknown as ReelScript,
  },
];

export const TEMPLATE_BY_ID: Record<string, TemplateDefinition> = Object.fromEntries(
  TEMPLATES.map((template) => [template.id, template]),
);

export function getTemplate(id: string): TemplateDefinition | undefined {
  return TEMPLATE_BY_ID[id];
}
