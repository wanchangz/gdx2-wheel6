export const groups = [
  {
    "key": "axle",
    "id": "E14",
    "roles": [
      "shaft",
      "end"
    ],
    "label": "主轴",
    "color": "#9daebc",
    "count": "1 根",
    "note": "沿侧视方向展开，观察主轴穿过轮毂内孔的关系。"
  },
  {
    "key": "hub",
    "id": "E14",
    "roles": [
      "hub",
      "collar"
    ],
    "label": "轮毂与轴环",
    "color": "#485361",
    "count": "1 组",
    "note": "深色轮毂两端的轴环随轮毂一起后移，露出主轴。"
  },
  {
    "key": "plates",
    "id": "E15",
    "roles": [
      "plate",
      "trim",
      "studs"
    ],
    "label": "前后轮板",
    "color": "#578A94",
    "count": "2 片",
    "note": "两片轮板沿轴线分开。透过观察窗可辨认模盒中线和两边的隔板。"
  },
  {
    "key": "dividers",
    "id": "E15",
    "roles": [
      "divider"
    ],
    "label": "工位隔板",
    "color": "#2b646b",
    "count": "8 块",
    "note": "隔板均分相邻工位的 45° 夹角，与两侧的模盒中线各相差 22.5°。"
  },
  {
    "key": "pockets",
    "id": "E45",
    "roles": [
      "pocket",
      "caps"
    ],
    "label": "模盒",
    "color": "#b8c7d0",
    "count": "8 组",
    "note": "两侧壁和底座形成开口朝外的凹槽。选一个工位单独查看，旋转到背面观察支脚。"
  },
  {
    "key": "tool",
    "id": "E28",
    "roles": [
      "fork",
      "heel"
    ],
    "label": "双指提升叉",
    "color": "#DA7947",
    "count": "1 组",
    "note": "两根指条从下方承托包体，横梁连接指条。展开后沿右下方寻找分开的叉体。"
  },
  {
    "key": "fixture",
    "id": "E28",
    "roles": [
      "mast"
    ],
    "label": "提升导向架",
    "color": "#596a79",
    "count": "1 组",
    "note": "两根立柱标示上升方向。它们位于转塔外侧，保持静止。"
  },
  {
    "key": "load",
    "id": "DEMO",
    "roles": [
      "sample"
    ],
    "label": "包体",
    "color": "#ffb13a",
    "count": "1 件",
    "note": "黄色包体沿模盒开口滑到双指上。演示中的位移表示几何关系。"
  }
];

const phases = ["起点", "左侧", "上料段", "轮顶", "右上", "右侧", "交接", "回程"];
const loaded = new Set([1]);
export function stationInfo(n) {
  const angle = (225 - 45 * (n - 1) + 360) % 360;
  const rest = loaded.has(n) ? '示例中，这个模盒内放有物料。' : '示例中，这个模盒为空。';
  return {
    label:String(n).padStart(2,'0') + ' · ' + phases[n-1],
    angle, note:rest + '工位编号表示固定方向。模盒随轮顺时针转过 45° 后到达下一工位。',
  };
}
