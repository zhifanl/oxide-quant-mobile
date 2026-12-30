import Svg, { Polyline } from "react-native-svg";

interface SparklineProps {
  values?: number[];
  width?: number;
  height?: number;
  color: string;
}

export function SparklineSvg({ values, width = 66, height = 24, color }: SparklineProps) {
  const clean = (values || []).filter((v) => typeof v === "number" && Number.isFinite(v));
  if (clean.length < 2) {
    return (
      <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
        <Polyline
          points={`2,${height / 2} ${width - 2},${height / 2}`}
          fill="none"
          stroke={color}
          strokeOpacity={0.35}
          strokeWidth={1.4}
        />
      </Svg>
    );
  }
  const min = Math.min(...clean);
  const max = Math.max(...clean);
  const span = max - min || 1;
  const pad = 2.5;
  const pts = clean
    .map((v, i) => {
      const x = pad + (i / (clean.length - 1)) * (width - pad * 2);
      const y = height - pad - ((v - min) / span) * (height - pad * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
      <Polyline
        points={pts}
        fill="none"
        stroke={color}
        strokeWidth={1.65}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}
