const SCALE_X = 0.75;

const NO_LINE_START = /[、。，．」』）】〉》！？ーぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮヵヶ…‥・]/;

type Unit = { text: string, kind: "cjk" | "ascii" };

function splitUnits(text: string) {
  const units: Unit[] = [];
  for (const char of text) {
    const kind = char.charCodeAt(0) > 0x7f && char !== " " ? "cjk" : "ascii";
    const last = units.at(-1);
    if (last && last.kind === kind && (kind === "ascii" || NO_LINE_START.test(char))) {
      last.text += char;
    } else {
      units.push({ text: char, kind });
    }
  }
  return units;
}

/**
 * 日本語だけを横に縮めて縦長に見せる。
 * 全角の字は 1em 幅なので、縮めた後の幅を字数から決めて配置のずれを防ぐ。
 */
export default function Condensed({ children }: { children: string }) {
  return splitUnits(children).map(({ text, kind }, i) => {
    if (kind === "cjk") {
      return (
        <span
          key={i}
          className="inline-block whitespace-nowrap origin-left"
          style={{ width: `${Array.from(text).length * SCALE_X}em`, transform: `scaleX(${SCALE_X})` }}
        >
          {text}
        </span>
      );
    }
    // 英数字を含まない記号（「 / 」など）は、ブラックレターにせず周りの日本語に合わせる
    if (!/[A-Za-z0-9]/.test(text)) {
      return <span key={i} style={{ fontFamily: "var(--font-noto-serif-jp)" }}>{text}</span>;
    }
    return text;
  });
}
