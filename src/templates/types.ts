import type { ComponentType } from "react";
import type { CalculateMetadataFunction } from "remotion";
import type { ReelScript } from "../core/schema";

/** Props every template component receives from Remotion. */
export interface TemplateProps {
  script: ReelScript;
  /** Debug overlay for Instagram's UI safe zones. */
  showSafeZones?: boolean;
  /** Remotion expects props to be index-signature compatible. */
  [key: string]: unknown;
}

/**
 * A template plugin: one entry in `src/templates/registry.ts`.
 * Adding a template = create its folder + add one entry here.
 */
export interface TemplateDefinition {
  /** Matches `ReelScript.template`. */
  id: string;
  /** Remotion <Composition id="..."> */
  compositionId: string;
  displayName: string;
  description: string;
  /** Example script shipped in /examples. */
  examplePath: string;
  component: ComponentType<TemplateProps>;
  calculateMetadata: CalculateMetadataFunction<TemplateProps>;
  defaultScript: ReelScript;
}
