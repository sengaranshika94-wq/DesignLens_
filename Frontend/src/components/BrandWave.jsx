export default function BrandWave({ className = 'w-[34%]' }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 180 106"
      fill="none"
      className={'pointer-events-none absolute right-0 top-0 text-[#4963f1] ' + className}
    >
      {Array.from({ length: 19 }, (_, i) => (
        <path
          key={i}
          stroke="currentColor"
          strokeOpacity={0.2 + i * 0.028}
          d={`M ${4 + i * 5} -5 C ${100 + i * 3} 18, ${50 + i * 6} ${108 - i * 3}, 185 ${97 - i * 4}`}
        />
      ))}
    </svg>
  );
}
