"use client";
import {
  RadialBarChart,
  RadialBar,
  ResponsiveContainer,
} from "recharts";


const CountChart = ({ boys, girls }: { boys: number; girls: number }) => {
  const data = [
    {
      name: "Girls",
      count: girls,
      fill: "#14b8a6",
    },
    {
      name: "Boys",
      count: boys,
      fill: "#0284c7",
    },
  ];

  return (
    <div className="h-64 min-w-0">
      <ResponsiveContainer width="100%" height="100%">
        <RadialBarChart
          cx="50%"
          cy="50%"
          innerRadius="35%"
          outerRadius="100%"
          barSize={28}
          data={data}
        >
          <RadialBar background dataKey="count" cornerRadius={8} />
        </RadialBarChart>
      </ResponsiveContainer>
    </div>
  );
};

export default CountChart;