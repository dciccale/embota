import { offers, price, sciencePlan } from "@embota/backend/catalog";
import type { Locale } from "./copy";

const en = {
  inside: "Inside a book",
  library: "Science books",
  create: "Create a science book",
  browse: "Explore books",
  heading: "Turn their big question",
  into: "into a ",
  emphasis: "science book.",
  intro:
    "From black holes to fevers and floating ice. Four AI science agents check every fact against real sources, draw clear diagrams and build a book for ages 3 to 12.",
  priceNote: `One payment · ${price(sciencePlan)} · No subscription`,
  heroAlt:
    "An otter and a child read an illustrated science book under a starry night sky with a telescope and floating planets.",
  teamTitle: "Meet your science team",
  teamIntro:
    "Write any question and choose your child’s age from 3 to 12. Four specialized AI agents research, explain, check facts and illustrate every page.",
  agents: {
    otter: [
      "The Researcher",
      "The otter searches museums, universities and science sites, saving every verified fact together with its source link.",
    ],
    elephant: [
      "The Explainer",
      "The elephant builds one clear path from the question to the answer, using everyday comparisons and an activity to try at home.",
    ],
    tortoise: [
      "The Fact Checker",
      "The tortoise checks every page twice for scientific accuracy and age level, flagging anything parents may want to review.",
    ],
    chameleon: [
      "The Illustrator",
      "The chameleon paints every scene and builds exact labeled diagrams whenever order, scale or counts matter.",
    ],
  } satisfies Record<string, [string, string]>,
  showcaseTitle: "Real facts, exact diagrams and open sources",
  showcaseIntro:
    "Every science book pairs large illustrations with labeled diagrams, a hands-on home activity, a glossary and source links you can open.",
  showcaseExample: "Real pages made with Embota Science",
  spreads: [
    {
      id: "planets",
      tab: "Planets in order",
      bookTitle: "¿Dónde vivimos? · Age 7",
      left: {
        src: "/books/donde-vivimos/cover.webp",
        caption: "Cover · Space & galaxies",
      },
      right: {
        src: "/books/donde-vivimos/2.webp",
        caption: "Exact diagram · Page 2",
      },
      detail:
        "When order or counts matter, code places every painted planet and label accurately and adds a “not to scale” note.",
    },
    {
      id: "immune",
      tab: "Fever & viruses",
      bookTitle: "Virus y fiebre · Age 11",
      left: {
        src: "/books/virus-y-fiebre/1.webp",
        caption: "Labeled cross-section · Page 1",
      },
      right: {
        src: "/books/virus-y-fiebre/9.webp",
        caption: "Activity, glossary & sources · Back page",
      },
      detail:
        "Older readers get accurate terms like antigen and hypothalamus, a hands-on experiment and real medical references from MedlinePlus and CDC.",
    },
    {
      id: "ice",
      tab: "Why ice floats",
      bookTitle: "Why Does Ice Bob? · Age 7",
      left: {
        src: "/books/why-does-ice-bob/cover.webp",
        caption: "Cover · Water molecules",
      },
      right: {
        src: "/books/why-does-ice-bob/4.webp",
        caption: "Molecular pattern · Page 4",
      },
      detail:
        "Zoom inside an ice cube to see how water molecules lock into a roomy six-sided honeycomb pattern that makes ice float.",
    },
    {
      id: "blackhole",
      tab: "Black holes",
      bookTitle: "Agujeros negros · Age 6",
      left: {
        src: "/books/agujeros-negros-por-que-no-sale-la-luz/cover.webp",
        caption: "Cover · Gravity & light",
      },
      right: {
        src: "/books/agujeros-negros-por-que-no-sale-la-luz/5.webp",
        caption: "Event horizon · Page 5",
      },
      detail:
        "Even invisible astronomy concepts become intuitive for younger children with gentle analogies and clearly labeled light paths.",
    },
  ],
  shelfTitle: "Explore real science books",
  shelfIntro:
    "Open any book, turn its pages and download the PDF. We made every one of them with Embota Science.",
  questions: "Questions about Embota Science",
  answers: [
    [
      "What ages are science books for?",
      "Choose any reading age from 3 to 12. Younger books use short sentences and everyday objects to read together; older books include deeper mechanisms, real scientific terms and how scientists know.",
    ],
    [
      "Where do the facts come from?",
      "The Researcher gathers facts from reliable science, museum and medical sources. Every book includes a list of source links on the last page and inside the editor so parents can open and verify them.",
    ],
    [
      "How much does a science book cost?",
      `One payment per book, with no subscription. Science books use Plus (${price(sciencePlan)}), which includes the cover, 8 illustrated pages, a home activity, glossary, sources, text and label editing, and ${offers[sciencePlan].redraws} new pictures.`,
    ],
    [
      "Can I edit the text, labels or pictures?",
      "Yes. Once the book is ready, you can edit every heading, paragraph, activity and glossary word, drag diagram labels to new positions, repaint illustrations and export an updated PDF.",
    ],
    [
      "What if the topic isn’t suitable for children?",
      "If the team cannot turn a question into a safe children’s science book, it stops before painting and lets you enter a different question at no extra cost.",
    ],
    [
      "Can I print the book at home?",
      "Yes. Every science book exports as a watermark-free A4 PDF designed for reading on screen or printing at home.",
    ],
  ] satisfies [string, string][],
  closing: "What does your child want to discover?",
  back: "More science books",
  pricingHint: `Science books use Plus (${price(sciencePlan)}), with ${offers[sciencePlan].redraws} new pictures included.`,
};

const es: typeof en = {
  inside: "Por dentro",
  library: "Libros de ciencia",
  create: "Crear un libro de ciencia",
  browse: "Ver libros",
  heading: "Convierte su gran pregunta",
  into: "en un libro de ",
  emphasis: "ciencia.",
  intro:
    "De agujeros negros a la fiebre o el hielo que flota. Cuatro agentes comprueban cada dato en fuentes reales, dibujan esquemas claros y crean un libro para edades de 3 a 12 años.",
  priceNote: `Un solo pago · ${price(sciencePlan, "es")} · Sin suscripción`,
  heroAlt:
    "Una nutria y una niña leen un libro de ciencia ilustrado bajo un cielo estrellado con un telescopio y planetas.",
  teamTitle: "Conoce a tu equipo científico",
  teamIntro:
    "Escribe cualquier pregunta y elige la edad de tu peque, de 3 a 12 años. Cuatro agentes de IA investigan, explican, verifican los datos e ilustran cada página.",
  agents: {
    otter: [
      "La investigadora",
      "La nutria busca en museos, universidades y fuentes científicas, y guarda cada dato comprobado con su enlace.",
    ],
    elephant: [
      "La divulgadora",
      "La elefanta traza un camino claro de la pregunta a la respuesta, con comparaciones cotidianas y una actividad para casa.",
    ],
    tortoise: [
      "La verificadora",
      "La tortuga revisa cada página dos veces para cuidar el rigor científico y el nivel, y señala cualquier detalle a revisar.",
    ],
    chameleon: [
      "El ilustrador",
      "El camaleón pinta cada escena y construye esquemas exactos con nombres cuando importan el orden, la escala o las cantidades.",
    ],
  },
  showcaseTitle: "Datos reales, esquemas exactos y fuentes abiertas",
  showcaseIntro:
    "Cada libro combina ilustraciones grandes con esquemas con nombres, una actividad práctica para casa, glosario y enlaces a las fuentes.",
  showcaseExample: "Páginas reales creadas con Embota Ciencia",
  spreads: [
    {
      id: "planets",
      tab: "Planetas en orden",
      bookTitle: "¿Dónde vivimos? · 7 años",
      left: {
        src: "/books/donde-vivimos/cover.webp",
        caption: "Portada · Espacio y galaxias",
      },
      right: {
        src: "/books/donde-vivimos/2.webp",
        caption: "Esquema exacto · Página 2",
      },
      detail:
        "Cuando el orden o las cantidades importan, el código coloca cada planeta y su nombre en el lugar correcto y añade la nota de escala.",
    },
    {
      id: "immune",
      tab: "Fiebre y virus",
      bookTitle: "Virus y fiebre · 11 años",
      left: {
        src: "/books/virus-y-fiebre/1.webp",
        caption: "Ilustración con nombres · Página 1",
      },
      right: {
        src: "/books/virus-y-fiebre/9.webp",
        caption: "Actividad, glosario y fuentes · Última página",
      },
      detail:
        "Los lectores mayores descubren términos reales como antígeno o hipotálamo, un experimento en casa y referencias médicas de MedlinePlus y los CDC.",
    },
    {
      id: "ice",
      tab: "Por qué flota el hielo",
      bookTitle: "Why Does Ice Bob? · 7 años",
      left: {
        src: "/books/why-does-ice-bob/cover.webp",
        caption: "Portada · Moléculas de agua",
      },
      right: {
        src: "/books/why-does-ice-bob/4.webp",
        caption: "Red molecular · Página 4",
      },
      detail:
        "Acercamos la vista al interior de un cubito de hielo para ver cómo las moléculas de agua forman un panal con huecos que hace que flote.",
    },
    {
      id: "blackhole",
      tab: "Agujeros negros",
      bookTitle: "Agujeros negros · 6 años",
      left: {
        src: "/books/agujeros-negros-por-que-no-sale-la-luz/cover.webp",
        caption: "Portada · Gravedad y luz",
      },
      right: {
        src: "/books/agujeros-negros-por-que-no-sale-la-luz/5.webp",
        caption: "Horizonte de sucesos · Página 5",
      },
      detail:
        "Incluso ideas invisibles de astronomía se entienden desde pequeños con comparaciones cercanas y trayectorias de luz claras.",
    },
  ],
  shelfTitle: "Explora libros de ciencia reales",
  shelfIntro:
    "Abre cualquier libro, pasa las páginas y descarga el PDF. Todos están hechos con Embota Ciencia.",
  questions: "Preguntas sobre Embota Ciencia",
  answers: [
    [
      "¿Para qué edades son los libros de ciencia?",
      "Puedes elegir cualquier edad de 3 a 12 años. Para los más pequeños usamos frases cortas y objetos cotidianos; para los mayores, mecanismos más profundos, términos científicos reales y cómo lo descubrió la ciencia.",
    ],
    [
      "¿De dónde salen los datos?",
      "La investigadora consulta fuentes fiables de ciencia, museos y medicina. Cada libro incluye los enlaces en la última página y dentro del editor para que puedas abrirlos y comprobarlos.",
    ],
    [
      "¿Cuánto cuesta un libro de ciencia?",
      `Un pago por libro, sin suscripción. Los libros de ciencia usan el plan Plus (${price(sciencePlan, "es")}), que incluye portada, 8 páginas ilustradas, actividad para casa, glosario, fuentes, edición de textos y nombres, y ${offers[sciencePlan].redraws} dibujos nuevos.`,
    ],
    [
      "¿Puedo editar los textos, los nombres o las imágenes?",
      "Sí. Cuando el libro esté listo podrás cambiar cualquier texto, actividad o palabra del glosario, mover los nombres sobre los esquemas, pedir dibujos nuevos y exportar el PDF actualizado.",
    ],
    [
      "¿Y si el tema no es adecuado para niños?",
      "Si el equipo no puede convertir una pregunta en un libro infantil seguro, se detiene antes de ilustrar y te permite escribir otra pregunta sin volver a pagar.",
    ],
    [
      "¿Puedo imprimir el libro en casa?",
      "Sí. Cada libro de ciencia se descarga en PDF A4 sin marcas de agua, listo para leer en pantalla o imprimir en casa.",
    ],
  ],
  closing: "¿Qué quiere descubrir tu peque hoy?",
  back: "Más libros de ciencia",
  pricingHint: `Los libros de ciencia usan el plan Plus (${price(sciencePlan, "es")}), con ${offers[sciencePlan].redraws} dibujos nuevos incluidos.`,
};

export const scienceCopy: Record<Locale, typeof en> = { en, es };
