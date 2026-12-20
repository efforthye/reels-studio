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
    displayName: "3D 마을 이장님 밈",
    description:
      "로블록스풍 파스텔 3D 마을과 이장님이 나오는 9:16 스토리 템플릿. 화사한 3D(three.js)로 그리고 로블록스 스튜디오 Luau로도 내보내요.",
    examplePath: "examples/in-this-town-mayor.json",
    component: InThisTown,
    calculateMetadata: calculateInThisTownMetadata,
    defaultScript: inThisTownExample as unknown as ReelScript,
  },
  {
    id: "ai-news",
    compositionId: COMPOSITION_IDS["ai-news"],
    displayName: "AI 뉴스 카드",
    description:
      "뉴스·스펙 분석용 키네틱 카드 템플릿. 헤드라인 등장, 불릿 카드, 숫자 강조, 진행 바를 보여 줘요.",
    examplePath: "examples/ai-news-sample.json",
    component: AiNews,
    calculateMetadata: calculateAiNewsMetadata,
    defaultScript: aiNewsExample as unknown as ReelScript,
  },
  {
    id: "pov-studio",
    compositionId: COMPOSITION_IDS["pov-studio"],
    displayName: "POV 스튜디오 (책상룸 + 에디터)",
    description:
      "블록 아바타가 책상에 앉은 아늑한 방을 멀티트랙 에디터 배경에 담고, 가운데 POV 문구와 댓글 유도 문구를 올려요.",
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
