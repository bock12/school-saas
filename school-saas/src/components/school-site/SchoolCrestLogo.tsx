import React from 'react';

interface SchoolCrestLogoProps {
  className?: string;
  monochrome?: boolean;
}

export function SchoolCrestLogo({
  className = 'h-14 w-14',
  monochrome = false,
}: SchoolCrestLogoProps) {
  const navy = monochrome ? 'currentColor' : '#0A224E';
  const gold = monochrome ? 'currentColor' : '#F5B82E';
  const goldLight = monochrome ? 'currentColor' : '#FBE082';
  const white = monochrome ? 'none' : '#FFFFFF';

  return (
    <svg
      viewBox="0 0 120 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Left & Right Laurel Wreaths */}
      <path
        d="M22 92C11 76 11 52 21 36C24 44 25 53 23 62C19 56 17 50 18 44M22 92C25 83 25 74 22 66M22 92C14 84 11 72 13 60"
        stroke={gold}
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M98 92C109 76 109 52 99 36C96 44 95 53 97 62C101 56 103 50 102 44M98 92C95 83 95 74 98 66M98 92C106 84 109 72 107 60"
        stroke={gold}
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Top Crest Sunburst / Graduation Book Crown */}
      <path
        d="M45 20L60 12L75 20V25H45V20Z"
        fill={navy}
        stroke={gold}
        strokeWidth="2.4"
      />
      <path d="M51 25V29M69 25V29" stroke={gold} strokeWidth="2.4" strokeLinecap="round" />

      {/* Outer Gold & Navy Shield */}
      <path
        d="M28 28H92V63C92 84 77 99 60 106C43 99 28 84 28 63V28Z"
        fill={navy}
        stroke={gold}
        strokeWidth="4"
        strokeLinejoin="round"
      />
      <path
        d="M34 34H86V62C86 79 74 92 60 98C46 92 34 79 34 62V34Z"
        fill={monochrome ? 'none' : '#102D63'}
        stroke={goldLight}
        strokeWidth="1.5"
      />

      {/* Open Book Inside Shield */}
      <path
        d="M42 44C49 41 56 42 60 46C64 42 71 41 78 44V62C71 59 64 60 60 64C56 60 49 59 42 62V44Z"
        fill={white}
        stroke={gold}
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path d="M60 46V64" stroke={navy} strokeWidth="1.8" />
      <path
        d="M47 49H55M47 54H54M65 49H73M66 54H73"
        stroke={navy}
        strokeWidth="1.5"
        strokeLinecap="round"
      />

      {/* Torch / Star Accent Below Book */}
      <path
        d="M60 69L62.2 74.2L67.8 74.6L63.5 78.2L64.9 83.6L60 80.7L55.1 83.6L56.5 78.2L52.2 74.6L57.8 74.2L60 69Z"
        fill={gold}
      />

      {/* Bottom Ribbon */}
      <path
        d="M19 96C34 103 86 103 101 96L97 107C82 113 38 113 23 107L19 96Z"
        fill={gold}
        stroke={navy}
        strokeWidth="2"
        strokeLinejoin="round"
      />
    </svg>
  );
}
