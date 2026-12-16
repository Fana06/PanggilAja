export function CleaningHeroIllustration({ className = "" }) {
  return (
    <svg
      className={`cleaning-hero-svg ${className}`.trim()}
      viewBox="0 0 280 210"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      focusable="false"
    >
      {/* Soft ambient circles */}
      <circle cx="145" cy="112" r="78" fill="#FFFFFF" fillOpacity="0.14" />
      <circle cx="145" cy="112" r="56" fill="#EBF3FF" fillOpacity="0.18" />
      <ellipse cx="144" cy="182" rx="92" ry="12" fill="#0A1A30" fillOpacity="0.18" />

      {/* Leaning broom & mop behind bucket */}
      <g transform="rotate(-14 196 105)">
        <rect x="190" y="24" width="10" height="114" rx="5" fill="#FEF3C7" />
        <rect x="190" y="24" width="10" height="22" rx="5" fill="#FBBF24" />
        <path d="M174 132C174 126.477 178.477 122 184 122H206C211.523 122 216 126.477 216 132V138H174V132Z" fill="#154399" />
        <path d="M172 138H218L224 174C224.6 177.8 221.6 181 217.8 181H172.2C168.4 181 165.4 177.8 166 174L172 138Z" fill="#93C5FD" />
        <path d="M182 146V175M195 146V175M208 146V175" stroke="#154399" strokeWidth="3" strokeLinecap="round" strokeOpacity="0.45" />
      </g>

      {/* Fluffy white soap foam overflowing the bucket */}
      <circle cx="110" cy="94" r="18" fill="#FFFFFF" />
      <circle cx="132" cy="86" r="22" fill="#FFFFFF" />
      <circle cx="156" cy="94" r="19" fill="#FFFFFF" />
      <circle cx="170" cy="105" r="14" fill="#EBF3FF" />
      <circle cx="98" cy="106" r="13" fill="#EBF3FF" />

      {/* Bucket body */}
      <path d="M88 106H182L173 175C172.2 180.7 167.3 185 161.5 185H108.5C102.7 185 97.8 180.7 97 175L88 106Z" fill="#FFFFFF" />
      <path d="M90 120H180L173 175C172.2 180.7 167.3 185 161.5 185H108.5C102.7 185 97.8 180.7 97 175L90 120Z" fill="#EBF3FF" />
      <rect x="82" y="100" width="106" height="14" rx="7" fill="#3D81F2" />
      <rect x="108" y="136" width="54" height="24" rx="12" fill="#154399" fillOpacity="0.12" />
      <path d="M124 148L131 155L146 140" stroke="#154399" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />

      {/* Cute spray bottle in front-left */}
      <g transform="rotate(-6 74 146)">
        <path d="M58 118H90C96.6 118 102 123.4 102 130V172C102 178.6 96.6 184 90 184H58C51.4 184 46 178.6 46 172V130C46 123.4 51.4 118 58 118Z" fill="#FFFFFF" />
        <rect x="52" y="138" width="44" height="26" rx="8" fill="#3D81F2" />
        <rect x="59" y="146" width="20" height="4" rx="2" fill="#FFFFFF" />
        <rect x="59" y="154" width="30" height="4" rx="2" fill="#EBF3FF" />
        <rect x="65" y="102" width="18" height="16" rx="4" fill="#154399" />
        <path d="M55 96C55 91.6 58.6 88 63 88H89C93.4 88 97 91.6 97 96V102H55V96Z" fill="#3D81F2" />
        <rect x="44" y="92" width="14" height="8" rx="4" fill="#FBBF24" />
        <path d="M90 102H98C101 102 103 105 102 108L98 114H90V102Z" fill="#154399" />
      </g>

      {/* Spray mist dots */}
      <circle cx="34" cy="88" r="3" fill="#FEF3C7" />
      <circle cx="24" cy="82" r="2.5" fill="#FFFFFF" fillOpacity="0.9" />
      <circle cx="26" cy="96" r="2.2" fill="#EBF3FF" />

      {/* Floating soap bubbles */}
      <circle cx="72" cy="60" r="11" fill="#FFFFFF" fillOpacity="0.28" stroke="#FFFFFF" strokeWidth="2" />
      <circle cx="69" cy="56" r="2.5" fill="#FFFFFF" />
      <circle cx="222" cy="70" r="14" fill="#FFFFFF" fillOpacity="0.22" stroke="#FFFFFF" strokeWidth="2" />
      <circle cx="218" cy="65" r="3" fill="#FFFFFF" />
      <circle cx="242" cy="112" r="8" fill="#EBF3FF" fillOpacity="0.35" stroke="#FFFFFF" strokeWidth="1.8" />
      <circle cx="116" cy="48" r="6" fill="#FFFFFF" fillOpacity="0.35" />

      {/* Warm golden sparkle stars */}
      <path d="M150 30L153.5 40.5L164 44L153.5 47.5L150 58L146.5 47.5L136 44L146.5 40.5L150 30Z" fill="#FBBF24" />
      <path d="M236 42L238.2 48.8L245 51L238.2 53.2L236 60L233.8 53.2L227 51L233.8 48.8L236 42Z" fill="#FEF3C7" />
      <path d="M44 122L45.8 127.2L51 129L45.8 130.8L44 136L42.2 130.8L37 129L42.2 127.2L44 122Z" fill="#FBBF24" />
    </svg>
  );
}

export function ServiceCartoonIcon({ variant = "room", size = 48 }) {
  const icons = {
    room: (
      <>
        <rect x="2" y="2" width="44" height="44" rx="14" fill="#EBF3FF" />
        <rect x="9" y="24" width="30" height="10" rx="4" fill="#154399" />
        <path d="M11 24V19C11 16.8 12.8 15 15 15H33C35.2 15 37 16.8 37 19V24H11Z" fill="#3D81F2" />
        <rect x="14" y="18" width="10" height="6" rx="3" fill="#FFFFFF" />
        <rect x="26" y="18" width="8" height="6" rx="3" fill="#FFFFFF" />
        <path d="M13 34V37M35 34V37" stroke="#154399" strokeWidth="2.8" strokeLinecap="round" />
        <path d="M35 9L36.4 12.6L40 14L36.4 15.4L35 19L33.6 15.4L30 14L33.6 12.6L35 9Z" fill="#FBBF24" />
      </>
    ),
    bathroom: (
      <>
        <rect x="2" y="2" width="44" height="44" rx="14" fill="#EBF3FF" />
        <circle cx="17" cy="18" r="5" fill="#FFFFFF" stroke="#3D81F2" strokeWidth="1.8" />
        <circle cx="25" cy="15" r="6" fill="#FFFFFF" stroke="#3D81F2" strokeWidth="1.8" />
        <circle cx="32" cy="19" r="4.5" fill="#FFFFFF" stroke="#3D81F2" strokeWidth="1.8" />
        <path d="M10 23H38V28C38 33 34 36 29 36H19C14 36 10 33 10 28V23Z" fill="#154399" />
        <rect x="8" y="21" width="32" height="4" rx="2" fill="#3D81F2" />
        <path d="M16 36L14 39M32 36L34 39" stroke="#154399" strokeWidth="2.4" strokeLinecap="round" />
        <path d="M36 9L37 11.5L39.5 12.5L37 13.5L36 16L35 13.5L32.5 12.5L35 11.5L36 9Z" fill="#FBBF24" />
      </>
    ),
    clothes: (
      <>
        <rect x="2" y="2" width="44" height="44" rx="14" fill="#EBF3FF" />
        <rect x="10" y="28" width="28" height="8" rx="4" fill="#154399" />
        <rect x="11" y="21" width="26" height="8" rx="4" fill="#3D81F2" />
        <rect x="13" y="14" width="22" height="8" rx="4" fill="#FFFFFF" stroke="#3D81F2" strokeWidth="1.8" />
        <path d="M18 18H30" stroke="#3D81F2" strokeWidth="2" strokeLinecap="round" />
        <path d="M36 8L37.2 11.3L40.5 12.5L37.2 13.7L36 17L34.8 13.7L31.5 12.5L34.8 11.3L36 8Z" fill="#FBBF24" />
      </>
    ),
    dishes: (
      <>
        <rect x="2" y="2" width="44" height="44" rx="14" fill="#EBF3FF" />
        <circle cx="24" cy="25" r="12" fill="#FFFFFF" stroke="#154399" strokeWidth="2.6" />
        <circle cx="24" cy="25" r="7" fill="#EBF3FF" stroke="#3D81F2" strokeWidth="2" />
        <circle cx="14" cy="14" r="3.5" fill="#3D81F2" fillOpacity="0.35" />
        <circle cx="35" cy="35" r="3" fill="#3D81F2" fillOpacity="0.4" />
        <path d="M35 9L36.3 12.7L40 14L36.3 15.3L35 19L33.7 15.3L30 14L33.7 12.7L35 9Z" fill="#FBBF24" />
      </>
    ),
    bedding: (
      <>
        <rect x="2" y="2" width="44" height="44" rx="14" fill="#EBF3FF" />
        <rect x="10" y="16" width="28" height="18" rx="6" fill="#FFFFFF" stroke="#154399" strokeWidth="2.4" />
        <path d="M11 25C15 22 20 22 24 25C28 28 33 28 37 25V31C37 32.7 35.7 34 34 34H14C12.3 34 11 32.7 11 31V25Z" fill="#3D81F2" />
        <path d="M36 9L37.2 12.3L40.5 13.5L37.2 14.7L36 18L34.8 14.7L31.5 13.5L34.8 12.3L36 9Z" fill="#FBBF24" />
      </>
    ),
    promo: (
      <>
        <rect x="2" y="2" width="44" height="44" rx="14" fill="#FEF3C7" />
        <path d="M24 10L35 14.5V23C35 30.2 30.2 35.8 24 38C17.8 35.8 13 30.2 13 23V14.5L24 10Z" fill="#154399" />
        <path d="M24 16L25.9 21.1L31 23L25.9 24.9L24 30L22.1 24.9L17 23L22.1 21.1L24 16Z" fill="#FBBF24" />
      </>
    )
  };

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      focusable="false"
    >
      {icons[variant] || icons.room}
    </svg>
  );
}

export function ServiceCardArtwork({ variant = "room" }) {
  return (
    <svg
      className="service-card-artwork-svg"
      viewBox="0 0 320 112"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      focusable="false"
    >
      <rect width="320" height="112" fill="url(#cardGrad)" />
      <defs>
        <linearGradient id="cardGrad" x1="0" y1="0" x2="320" y2="112" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#EBF3FF" />
          <stop offset="100%" stopColor="#DCEBFF" />
        </linearGradient>
      </defs>
      <circle cx="272" cy="24" r="54" fill="#3D81F2" fillOpacity="0.12" />
      <circle cx="48" cy="100" r="42" fill="#154399" fillOpacity="0.07" />
      <circle cx="195" cy="96" r="24" fill="#FFFFFF" fillOpacity="0.55" />

      {/* Minimalist clean room vignette */}
      <g transform="translate(204, 24)">
        <rect x="6" y="42" width="76" height="22" rx="8" fill="#154399" />
        <path d="M12 42V29C12 24.6 15.6 21 20 21H68C72.4 21 76 24.6 76 29V42H12Z" fill="#3D81F2" />
        <rect x="18" y="27" width="22" height="14" rx="6" fill="#FFFFFF" />
        <rect x="46" y="27" width="22" height="14" rx="6" fill="#FFFFFF" />
        <path d="M16 64V70M72 64V70" stroke="#154399" strokeWidth="5" strokeLinecap="round" />
      </g>

      {/* Subtle floating bubbles & golden sparkles */}
      <circle cx="182" cy="34" r="7" fill="#FFFFFF" fillOpacity="0.85" stroke="#3D81F2" strokeWidth="1.5" />
      <circle cx="168" cy="48" r="4" fill="#3D81F2" fillOpacity="0.3" />
      <path d="M286 18L288.2 24.8L295 27L288.2 29.2L286 36L283.8 29.2L277 27L283.8 24.8L286 18Z" fill="#FBBF24" />
      <path d="M196 14L197.4 18.6L202 20L197.4 21.4L196 26L194.6 21.4L190 20L194.6 18.6L196 14Z" fill="#FBBF24" />
      {variant === "promo" && (
        <circle cx="298" cy="68" r="9" fill="#FEF3C7" fillOpacity="0.9" />
      )}
    </svg>
  );
}
