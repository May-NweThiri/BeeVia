export const COURSE_COLOURS = [
  { id: "blue", label: "Blue", background: "#DCEBFF", text: "#123F78" },
  { id: "green", label: "Green", background: "#D8F0E2", text: "#14503A" },
  { id: "peach", label: "Peach", background: "#FFE1D6", text: "#7A2D12" },
  { id: "purple", label: "Purple", background: "#E9E3FB", text: "#432F80" },
  { id: "pink", label: "Pink", background: "#FBE0EC", text: "#7A1F4B" },
  { id: "teal", label: "Teal", background: "#D5F1F5", text: "#0D4A55" },
] as const;

export type CourseColourId = (typeof COURSE_COLOURS)[number]["id"];
