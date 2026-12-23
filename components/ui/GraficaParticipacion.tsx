import React from "react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

type Mes = { name: string; participación: number };

interface PuntoProps {
  cx?: number;
  cy?: number;
  index?: number;
  payload?: Mes;
}

const TINTA = "#1d5c88";
const EJE = { fill: "#5c5c5c", fontSize: 15 };

/**
 * La participación mes a mes como un camino de puntos, con la cruz del logo en
 * el último mes. El porcentaje va escrito en cada parada.
 */
const GraficaParticipacion: React.FC<{ datos: Mes[] }> = ({ datos }) => {
  const parada = ({ cx, cy, index = 0, payload }: PuntoProps) => {
    if (cx === undefined || cy === undefined || !payload) return <g key={index} />;
    const ultima = index === datos.length - 1;
    // Cerca del 0% no cabe debajo: se escribe encima.
    const arriba = payload.participación < 18;

    return (
      <g key={index}>
        {ultima && !arriba && (
          <path
            d={`M${cx} ${cy}V${cy - 40}M${cx - 14} ${cy - 28}H${cx + 14}`}
            stroke="#000"
            strokeWidth={6}
            strokeLinecap="round"
          />
        )}
        <circle cx={cx} cy={cy} r={8} fill="#fff" stroke="#000" strokeWidth={4} />
        <text
          x={cx}
          y={arriba ? cy - 16 : cy + (ultima ? 34 : 30)}
          textAnchor="middle"
          fontSize={ultima ? 22 : 17}
          fontWeight={900}
          fill="#000"
        >
          {payload.participación}%
        </text>
      </g>
    );
  };

  return (
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart data={datos} margin={{ top: 44, right: 26, bottom: 6, left: 6 }}>
        <CartesianGrid vertical={false} stroke="#e4e4e1" />
        <XAxis
          dataKey="name"
          axisLine={false}
          tickLine={false}
          tick={EJE}
          dy={10}
          padding={{ left: 24, right: 24 }}
        />
        <YAxis
          axisLine={false}
          tickLine={false}
          tick={EJE}
          unit="%"
          domain={[0, 100]}
          ticks={[0, 50, 100]}
          width={48}
        />
        <Tooltip
          contentStyle={{ borderRadius: "12px", border: "2px solid #000", color: "#000" }}
          formatter={(value: number) => [`${value}%`, "Participación"]}
        />
        <Area
          type="monotone"
          dataKey="participación"
          stroke={TINTA}
          strokeWidth={6}
          strokeLinecap="round"
          strokeDasharray="0 11"
          fill="#dbedf9"
          fillOpacity={1}
          dot={parada}
          activeDot={false}
          connectNulls
          isAnimationActive={false}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
};

export default GraficaParticipacion;
