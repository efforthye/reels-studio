import React from "react";
import { Composition } from "remotion";
import { buildTimeline } from "./core/timeline";
import { TEMPLATES } from "./templates/registry";

/**
 * Registers one Remotion <Composition> per registered template.
 * duration/fps/size are recalculated from the script via calculateMetadata,
 * so any example or custom script renders at its own length.
 */
export const RemotionRoot: React.FC = () => {
  return (
    <>
      {TEMPLATES.map((template) => {
        const timeline = buildTimeline(template.defaultScript);
        return (
          <Composition
            key={template.compositionId}
            id={template.compositionId}
            component={template.component}
            durationInFrames={timeline.totalFrames}
            fps={timeline.fps}
            width={timeline.width}
            height={timeline.height}
            defaultProps={{
              script: template.defaultScript,
              showSafeZones: false,
            }}
            calculateMetadata={template.calculateMetadata}
          />
        );
      })}
    </>
  );
};
