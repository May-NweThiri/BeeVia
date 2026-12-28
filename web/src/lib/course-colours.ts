export const COURSE_COLOURS = [
  { id: "architecture-drawing", label: "Architecture Drawing", background: "#DCEBFF", text: "#123F78" },
  { id: "portfolio", label: "Portfolio", background: "#D8F0E2", text: "#14503A" },
  { id: "model-making", label: "Model Making", background: "#FFE1D6", text: "#7A2D12" },
  { id: "software", label: "Software", background: "#E9E3FB", text: "#432F80" },
  { id: "childrens-art", label: "Children's Art", background: "#FBE0EC", text: "#7A1F4B" },
  { id: "junior-drawing", label: "Junior Drawing", background: "#D5F1F5", text: "#0D4A55" },
] as const;

export type CourseColourId = (typeof COURSE_COLOURS)[number]["id"];
