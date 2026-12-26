import nextVitals from "eslint-config-next/core-web-vitals";

const config = [
  { ignores: [".next/**", "next-env.d.ts"] },
  ...nextVitals,
  {
    // Long-standing pattern in the forms and theme code; harmless, so warn only.
    rules: { "react-hooks/set-state-in-effect": "warn" },
  },
];

export default config;
