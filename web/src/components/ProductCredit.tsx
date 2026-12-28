import { PRODUCT_BY, PRODUCT_MAKER } from "@/lib/brand";

export function ProductCredit() {
  return (
    <p className="product-credit">
      {PRODUCT_BY} <TechHiveMark /> <strong>{PRODUCT_MAKER}</strong>
    </p>
  );
}

function TechHiveMark() {
  return (
    <svg className="techhive-mark" width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
      <path fill="#4338CA" d="M11 1.4 19.4 6.2v9.6L11 20.6 2.6 15.8V6.2Z" />
      <path fill="#fff" d="M6 6.6h10v2.05h-3.9V15.6H9.9V8.65H6Z" />
    </svg>
  );
}
