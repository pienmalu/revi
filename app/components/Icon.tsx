const PATHS = {
  // 交差する2本の矢印（ランダムな論文へ）
  shuffle:
    "M2 18h1.4c1.3 0 2.500-.6 3.300-1.700l6.100-8.600c.7-1.100 2-1.700 3.300-1.700H22m-4-4 4 4-4 4M2 6h1.900c1.500 0 2.900.9 3.600 2.200M22 18h-5.900c-1.300 0-2.600-.7-3.300-1.800l-.5-.8m5.700-1.400 4 4-4 4",
  comment: "M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z",
  lock: "M7 11V7a5 5 0 0 1 10 0v4M5 11h14a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2z",
} as const;

export function Icon({ name }: { name: keyof typeof PATHS }) {
  return (
    <svg
      className="icon"
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
