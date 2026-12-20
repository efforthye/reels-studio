import React from "react";

export interface TextSegment {
  text: string;
  match: boolean;
}

/** Split text around the first occurrence of `highlight`. */
export function splitByHighlight(text: string, highlight?: string): TextSegment[] {
  if (!highlight || !text.includes(highlight)) {
    return [{ text, match: false }];
  }
  const index = text.indexOf(highlight);
  const before = text.slice(0, index);
  const after = text.slice(index + highlight.length);
  return [
    ...(before ? [{ text: before, match: false }] : []),
    { text: highlight, match: true },
    ...(after ? [{ text: after, match: false }] : []),
  ];
}

export function splitLines(text: string): string[] {
  return text.split("\n");
}

export interface HighlightedLinesProps {
  text: string;
  highlight?: string;
  style?: React.CSSProperties;
  lineStyle?: React.CSSProperties;
  highlightStyle?: React.CSSProperties;
}

/**
 * Renders multi-line text, coloring the `highlight` substring.
 * Works for both the hook banner and news headlines.
 */
export const HighlightedLines: React.FC<HighlightedLinesProps> = ({
  text,
  highlight,
  style,
  lineStyle,
  highlightStyle,
}) => {
  const lines = splitLines(text);
  return (
    <div style={style}>
      {lines.map((line, lineIndex) => (
        <div key={`${line}-${lineIndex}`} style={lineStyle}>
          {splitByHighlight(line, highlight).map((segment, segIndex) =>
            segment.match ? (
              <span
                key={`${segment.text}-${segIndex}`}
                style={{ color: "inherit", ...highlightStyle }}
              >
                {segment.text}
              </span>
            ) : (
              <React.Fragment key={`${segment.text}-${segIndex}`}>
                {segment.text}
              </React.Fragment>
            ),
          )}
        </div>
      ))}
    </div>
  );
};
