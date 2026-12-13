<template>
  <svg class="stageScene" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 214" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id="stageFloor" x2="0.8" y2="1">
        <stop stop-color="#d1e5ee" />
        <stop offset="0.55" stop-color="#f4fafc" />
        <stop offset="1" stop-color="#deedf1" />
      </linearGradient>
      <linearGradient id="stageWall" x2="0.85" y2="0.8">
        <stop stop-color="#fff" />
        <stop offset="1" stop-color="#e1ecf3" />
      </linearGradient>
      <linearGradient id="stageTeal" x2="1" y2="0.3">
        <stop stop-color="#45d5d1" />
        <stop offset="1" stop-color="#087990" />
      </linearGradient>
      <linearGradient id="stageView">
        <stop stop-color="#0eb9b8" stop-opacity="0.32" />
        <stop offset="1" stop-color="#0eb9b8" stop-opacity="0.04" />
      </linearGradient>
      <pattern id="stageGrid" width="44" height="16" patternUnits="userSpaceOnUse">
        <path d="M0 0 44 16M0 16 44 0" stroke="#90b5c6" stroke-width="0.65" opacity="0.48" />
      </pattern>
      <path id="stageBase" d="m24 120 174-63 177 64-174 68Z" />
      <g id="stageActor">
        <ellipse cx="1" cy="0" rx="11" ry="3.5" fill="#077989" opacity="0.15" />
        <path d="M-3-15-4-2M3-15 4-2" fill="none" stroke="#137e90" stroke-width="4.8" stroke-linecap="round" />
        <rect x="-6.5" y="-32" width="13" height="20" rx="5.5" fill="url(#stageTeal)" />
        <circle cy="-38" r="5.5" fill="url(#stageTeal)" />
      </g>
    </defs>
    <ellipse cx="203" cy="178" rx="117" ry="17" fill="#508395" opacity="0.08" />
    <path d="m24 120 177 69v9L24 129Z" fill="#c6dbe5" />
    <path d="m201 189 174-68v9l-174 68Z" fill="#99b9cc" />
    <use href="#stageBase" fill="url(#stageFloor)" />
    <use href="#stageBase" fill="url(#stageGrid)" />
    <path d="m52 110 130-48 120 43-52 20-91-33-81 28Z" fill="#86aec2" opacity="0.18" />
    <path d="m80 65 101-37 11 4-101 37Z" fill="#e1edf4" />
    <path d="M80 65v42l11 4V69Z" fill="#acc6d7" />
    <path d="m91 69 101-37v42l-101 37Z" fill="url(#stageWall)" />
    <path d="m190 12 13-5 121 44-13 5Z" fill="#d7e8ef" />
    <path d="m311 56 13-5v86l-13 5Z" fill="#99b7cc" />
    <g transform="matrix(1 .364 0 1 190 12)">
      <path d="M32 86V49a28 28 0 0 1 56 0v37l13-10V39a28 28 0 0 0-56 0v37Z" fill="#9ebdd1" />
      <path d="M0 0h121v86H88V49a28 28 0 0 0-56 0v37H0Z" fill="url(#stageWall)" stroke="#c8dde7" stroke-width="0.7" />
    </g>
    <path d="m160 91 38-14 31 11-38 14ZM148 104l12-5 31 11-12 5ZM136 117l12-5 31 11-12 5Z" fill="#f9fdff" stroke="#d1e3eb" />
    <path d="m160 91 31 11v8l-31-11ZM148 104l31 11v8l-31-11ZM136 117l31 11v8l-31-11Z" fill="#c3d9e4" />
    <path d="m167 128 12-5v-8l12-5v-8l38-14v24l-62 24Z" fill="#93b6cc" />
    <path d="M116 145C154 158 202 175 242 157S263 130 250 126" fill="none" stroke="#0899a7" stroke-width="1.8" stroke-dasharray="4 5" stroke-linecap="round" />
    <circle cx="116" cy="145" r="4" fill="#fff" stroke="#0997a5" stroke-width="2" />
    <path d="m257 122-8 4 5 7" fill="none" stroke="#0997a5" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
    <path d="m113 105 96-51 8 74-104-14Z" fill="url(#stageView)" />
    <use href="#stageActor" transform="translate(196 89) scale(.87)" />
    <use href="#stageActor" transform="translate(227 142)" />
    <g transform="translate(97 112)">
      <path d="M0 1-15 29M0 1l15 28M0 1v23" fill="none" stroke="#28566a" stroke-width="3.5" stroke-linecap="round" />
      <path d="m10-10 12-7v17l-12-4Z" fill="#0c7789" />
      <rect x="-16" y="-17" width="30" height="20" rx="4" fill="url(#stageTeal)" />
      <rect x="-10" y="-22" width="16" height="5" rx="2" fill="#26596b" />
      <circle cx="-9" cy="-10" r="2" fill="#fff" />
      <rect x="-5" y="2" width="10" height="4" rx="2" fill="#20465c" />
    </g>
    <path d="M52 62V46h16m264 0h16v16M52 149v16h16m264 0h16v-16" fill="none" stroke="#22acb5" stroke-width="1.5" opacity="0.6" />
  </svg>
</template>
