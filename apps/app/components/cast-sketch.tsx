// Match the subject first. Later details often compare a character to someone else.
const subjects = {
  monsterTruck: /\b(?:monster[ -]?truck|cami[oó]n(?:eta)? monstruo)\b/i,
  truck: /\b(?:truck|pickup|camión|camion|camioneta)\b/i,
  bird: /\b(?:birds?|birdie|chick|sparrow|robin|owl|duck|p[aá]jar(?:os?|as?|it[oa]s?)|aves?|pollito|gorrión|búho|pato)\b/i,
  animal:
    /\b(?:dragon|dragón|fox|rabbit|cat|wolf|dog|os[oa]|zorr[oa]|gat[oa]|perr[oa]|conej[oa]|bunny|bear)\b/i,
  person:
    /\b(?:human|boy|girl|man|woman|child|niñ[oa]|hombre|mujer|human[oa])\b/i,
};
type Kind = keyof typeof subjects;

export function sketchKind(description: string, name: string) {
  for (const text of [description, name]) {
    let first = Infinity;
    let kind: Kind | undefined;
    for (const key of Object.keys(subjects) as Kind[]) {
      const index = text.search(subjects[key]);
      if (index >= 0 && index < first) {
        kind = key;
        first = index;
      }
    }
    if (kind) return kind;
  }
  return "person";
}

// The designer puts palette swatches next to the features they describe.
function swatch(description: string, feature: RegExp, fallback: string) {
  for (const [, phrase, hex] of description.matchAll(
    /([^#.,;\n]+?)(#[a-f0-9]{6})\b/gi,
  )) {
    if (phrase && hex && feature.test(phrase)) return hex;
  }
  return fallback;
}

function Tire({ x, hub, small }: { x: number; hub: string; small: boolean }) {
  return (
    <g
      transform={`translate(${x} ${small ? 79 : 74}) scale(${small ? 0.75 : 1})`}
    >
      <circle
        r="20"
        fill="#52616a"
        strokeWidth="6"
        strokeDasharray="6 4.47"
        strokeLinecap="butt"
      />
      <circle r="18" fill="#52616a" />
      <path d="M-14 -3Q-12 -14 0 -14" stroke="#fffaf0" opacity=".58" />
      <circle r="10" fill={hub} />
      <circle r="4" fill="#fffaf0" />
    </g>
  );
}

type SketchProps = {
  description: string;
  notes: string;
  asleep: boolean;
  surprise: boolean;
};

export function Truck({
  description,
  notes,
  asleep,
  surprise,
  monster,
}: SketchProps & { monster: boolean }) {
  const paint = swatch(
    description,
    /body|paint|carrocería|pintura/i,
    "#87b8b2",
  );
  const trim = swatch(
    description,
    /bumper|grille|parachoques|parrilla/i,
    "#fff5db",
  );
  const hub = swatch(description, /hubcaps?|tapacubos|llantas/i, trim);
  const mirror = swatch(description, /mirrors?|retrovisores?/i, paint);
  const muddy =
    /\b(?:mud\w*|barro|embarrad\w*)\b/i.test(notes) &&
    !/bath|baño/i.test(notes);
  return (
    <>
      {asleep && <path d="M12 15h9l-9 10h9 M23 4h6l-6 7h6" />}
      {surprise && <path d="M99 19l5 -8 M103 25l10 -3" />}
      <ellipse
        cx="60"
        cy="94"
        rx="55"
        ry="4"
        fill="currentColor"
        opacity=".14"
        stroke="none"
      />
      <circle
        cx="99"
        cy={monster ? 72 : 76}
        r={monster ? 18 : 14}
        fill="currentColor"
      />
      <path d="M19 58h79v16H19z" fill="#899399" />
      <g transform={monster ? undefined : "translate(0 6)"}>
        {/* Cab, side window and pickup bed */}
        <path
          d="M6 57V34H30L35 16Q36 10 46 10H80Q88 10 90 18L96 37L110 42Q115 44 114 60L95 66H12Z"
          fill={paint}
        />
        <path d="M35 35L39 17H50L48 35Z" fill="#dce8e7" />
        <path d="M11 41h15 M39 40h6 M54 41H102" stroke={trim} />
        <path
          d="M53 35L55 18Q55 15 60 15H81Q85 15 86 19L91 35Z"
          fill="#fffdf5"
        />
        <path d="M52 35l-5 -3 M93 33l6 -3" />
        <rect x="41" y="25" width="8" height="10" rx="3" fill={mirror} />
        <rect x="97" y="24" width="7" height="10" rx="3" fill={mirror} />
        <path
          d={asleep ? "M60 26q4 5 8 0 M76 26q4 5 8 0" : "M65 24v4 M80 24v4"}
          strokeWidth="3.5"
        />
        <path d="M86 45H113V60H86Z" fill={trim} />
        <path
          d={surprise ? "M98 49a3 3 0 1 0 .1 0" : "M91 50q6 8 12 0"}
          strokeWidth="2.8"
        />
        <path d="M80 60H116V66H80Z" fill={trim} />
        <circle cx="109" cy="50" r="3" fill="#fadb85" />
        <path d="M5 57Q23 36 42 57 M53 57Q69 35 85 53" strokeWidth="5" />
      </g>
      <Tire x={24} hub={hub} small={!monster} />
      <Tire x={71} hub={hub} small={!monster} />
      {muddy && (
        <g fill="#bf9874" stroke="#83654e">
          <path d="M5 94q-4 -9 15 -7q6 -10 14 1q14 -3 13 6Z M50 94q-1 -8 12 -6q9 -13 17 -1q17 -2 17 7Z" />
          <path d="M47 84q-9 -15 -4 -12q4 1 4 12 M96 85q7 -14 11 -9q2 3 -11 9" />
        </g>
      )}
    </>
  );
}

export function Bird({ description, notes, asleep, surprise }: SketchProps) {
  const feathers = swatch(description, /feathers?|pluma(?:je|s)?/i, "#9cb6c5");
  const chest = swatch(description, /chest|pecho/i, "#fffaec");
  const beak = swatch(description, /beak|pico/i, "#f7c468");
  const crest = /crest|copete|penacho/i.test(description);
  const rope = /\b(?:rope|cuerda|soga)\b/i;
  return (
    <>
      <ellipse
        cx="57"
        cy="93"
        rx="27"
        ry="3"
        fill="currentColor"
        opacity=".14"
        stroke="none"
      />
      <path
        d="M51 74v17h-7 M63 74v17h-7 M72 66L94 51Q96 60 89 65Q100 61 95 68Q90 75 73 74"
        fill={feathers}
      />
      <path
        d="M31 49C20 24 61 13 71 36Q77 47 76 52C99 91 23 98 31 49Z"
        fill={feathers}
      />
      {crest && <path d="M44 27Q33 12 55 21Q76 8 59 27" fill={feathers} />}
      <path d="M32 57Q54 54 62 81Q32 86 32 57" fill={chest} stroke="none" />
      <path
        d={asleep ? "M37 41q3 4 6 0 M51 41q3 4 6 0" : "M40 40v3 M54 40v3"}
        strokeWidth="3.5"
      />
      <path
        d={surprise ? "M46 45l-13 3 9 8 6 -6Z" : "M46 45l-14 3 12 5 4 -4Z"}
        fill={beak}
      />
      <path d="M60 58Q65 49 82 48Q77 70 61 66" fill={feathers} />
      <path d="M55 50h6" strokeWidth="3" stroke="#d98778" />
      {rope.test(notes) && rope.test(description) && (
        <path
          d="M37 50Q18 56 26 70C34 87 39 61 24 68S20 90 35 83"
          stroke={swatch(description, rope, "#a7794a")}
          strokeWidth="3"
        />
      )}
    </>
  );
}
