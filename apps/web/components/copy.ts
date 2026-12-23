const en = {
  meta: {
    title: "Embota · Create a children’s picture book",
    description:
      "Turn an idea or a manuscript into an illustrated story for ages 1–8. Design the characters, edit each scene and download a PDF to read or print.",
  },
  home: "/",
  pricing: "/pricing",
  privacy: "/privacy",
  privacyLabel: "Privacy policy",
  pricingLabel: "Pricing",
  story: "/books/dandy/mixed",
  dandyAssets: "/books/dandy-mixed",
  team: "How it works",
  cast: "Characters",
  library: "Storybooks",
  faq: "FAQ",
  language: "Language",
  menu: "Menu",
  signIn: "Sign in",
  signUp: "Get started",
  create: "Create a book",
  browse: "Explore stories",
  heading: "Turn your idea",
  into: "into a ",
  emphasis: "storybook.",
  intro:
    "Bring a bedtime idea or a story you’ve written. Our AI team helps you create a picture book to read together, on screen or in print.",
  heroAlt: "Dandy the blue dragon and Molly share a book under a willow tree.",
  teamTitle: "Meet your creative team",
  teamIntro:
    "You choose the age, language and art style. Four AI agents help you bring the story to life, one page at a time.",
  agents: {
    fox: [
      "The Storyteller",
      "Give the fox a hungry dragon and a village picnic. You’ll get a plot, dialogue and a story written for your reader’s age.",
    ],
    owl: [
      "The Editor",
      "The owl revises the story for reading aloud. A well-placed pause makes the next GRRRRRUMBLE! even more fun.",
    ],
    rabbit: [
      "The Designer",
      "The rabbit draws your cast from different angles. Change a detail, like Dandy’s scarf, before you approve the designs.",
    ],
    bear: [
      "The Illustrator",
      "The bear turns each scene into a full page or a series of panels, using your approved cast as a guide.",
    ],
  } satisfies Record<string, [string, string]>,
  castTitle: "Your characters, the same on every page",
  castIntro:
    "You approve how everyone in your story looks. Embota then checks each final illustration against your character sheet and flags any detail that doesn’t match.",
  castExample: "An example from “Dandy the Dragon’s Big, Growly Tummy”",
  people: {
    dandy: [
      "Dandy",
      "Look for the golden horns, cream belly and red scarf with white spots.",
    ],
    molly: [
      "Molly",
      "Two low pigtails, a pink cardigan and a sunny yellow dress.",
    ],
    baker: [
      "The baker",
      "A tall white hat, a curled moustache and a flour-dusted brown apron.",
    ],
    mayor: [
      "The mayor",
      "The mayor keeps his black top hat and purple coat, even at the picnic.",
    ],
  } satisfies Record<string, [string, string]>,
  sheet: "Character sheet",
  scene: "In the book",
  views: "Front and side views",
  shelfTitle: "A story to share tonight",
  shelfIntro:
    "Open a book and turn its pages. We made every one of them with Embota.",
  age: (years: number) => `Age ${years}`,
  otherLanguage: "In Spanish",
  idea: "The idea:",
  modes: { book: "Picture book", text: "Read-aloud text" },
  dandy: "Dandy the Dragon’s Big, Growly Tummy",
  dandyBlurb:
    "Dandy ate the pie. Then the bread. Then the baker. How do you say sorry to a whole village when it’s inside your tummy?",
  pdf: "Illustrated PDF",
  aloudPdf: "Read-aloud PDF",
  pages: "pages",
  back: "More stories",
  enlarge: "Enlarge page",
  controls: {
    previous: "Previous page",
    next: "Next page",
    page: "Page",
    cover: "Cover",
    open: "Read in full screen",
    close: "Close",
  },
  questions: "A few questions before you start",
  answers: [
    [
      "Can I use a story I’ve already written?",
      "Yes. Paste your manuscript and choose “Use my manuscript” to preserve your words. You can review the shorter captions and dialogue before the illustrations are drawn.",
    ],
    [
      "Who can I make a book for?",
      "Choose a reading age from 1 to 8. Try a few simple scenes for a toddler or a longer adventure for an older child. Each book can have 1 to 20 pages plus a cover.",
    ],
    [
      "Can I change just one illustration?",
      "Yes. Open the page, describe what you want to change and compare the result with earlier versions. You can also edit dialogue or move a page without redrawing the pictures.",
    ],
    [
      "How do I print my book?",
      "Choose the print PDF for a cover and pages with extra space around the edges for trimming. For a tablet or a laptop, choose the digital PDF.",
    ],
  ] satisfies [string, string][],
  closing: "What happens in your story?",
  myBooks: "My books",
};

const es: typeof en = {
  meta: {
    title: "Embota · Crea un cuento ilustrado para niños",
    description:
      "Convierte una idea o un manuscrito en un cuento ilustrado para niños de 1 a 8 años. Diseña los personajes, edita cada escena y descarga el PDF para leerlo o imprimirlo.",
  },
  home: "/es",
  pricing: "/es/precios",
  privacy: "/es/privacidad",
  privacyLabel: "Política de privacidad",
  pricingLabel: "Precios",
  story: "/es/books/dandy/mixed",
  dandyAssets: "/books/dandy-mixed/es",
  team: "Cómo funciona",
  cast: "Personajes",
  library: "Cuentos",
  faq: "Preguntas frecuentes",
  language: "Idioma",
  menu: "Menú",
  signIn: "Iniciar sesión",
  signUp: "Empezar",
  create: "Crear un cuento",
  browse: "Ver cuentos",
  heading: "Convierte tu idea",
  into: "en un ",
  emphasis: "cuento.",
  intro:
    "Cuéntanos tu idea o trae una historia que ya hayas escrito. Nuestro equipo de IA te ayuda a crear un libro ilustrado para leer en familia, en pantalla o en papel.",
  heroAlt: "Dandy, el dragón azul, y Molly leen juntos bajo un sauce.",
  teamTitle: "Conoce a tu equipo creativo",
  teamIntro:
    "Tú eliges la edad, el idioma y el estilo de las ilustraciones. Cuatro agentes de IA te ayudan a dar vida al cuento, página a página.",
  agents: {
    fox: [
      "El narrador",
      "Dale al zorro un dragón hambriento y una merienda en el pueblo. Él inventará la trama y los diálogos según la edad de quien vaya a leer el cuento.",
    ],
    owl: [
      "El editor",
      "El búho revisa el ritmo de la historia para que suene bien al leerla en voz alta. Una pausa justo antes del ¡GRRRRR! hace que dé más risa.",
    ],
    rabbit: [
      "La diseñadora",
      "La coneja dibuja a tus personajes desde varios ángulos. Puedes cambiar detalles, como el pañuelo de Dandy, antes de aprobar los diseños.",
    ],
    bear: [
      "El ilustrador",
      "El oso convierte cada escena en una ilustración a toda página o en varias viñetas. Para dibujar a los personajes, se guía por los diseños que has aprobado.",
    ],
  },
  castTitle: "Tus personajes, iguales en cada página",
  castIntro:
    "Tú apruebas el aspecto de cada personaje de tu cuento. Después, Embota compara cada ilustración final con la ficha de personajes y te avisa si algún detalle no encaja.",
  castExample:
    "Un ejemplo del cuento «Dandy, el dragón al que le rugía la barriga»",
  people: {
    dandy: [
      "Dandy",
      "Fíjate en los cuernos dorados, la barriga de color crema y el pañuelo rojo con lunares blancos.",
    ],
    molly: [
      "Molly",
      "Dos coletas bajas, una chaqueta rosa y un vestido amarillo como el sol.",
    ],
    baker: [
      "El panadero",
      "Un gorro blanco, un bigote con las puntas hacia arriba y un delantal marrón con restos de harina.",
    ],
    mayor: [
      "El alcalde",
      "El alcalde lleva su chistera negra y su chaqueta morada hasta en la merienda.",
    ],
  },
  sheet: "Ficha de personaje",
  scene: "En el cuento",
  views: "De frente y de perfil",
  shelfTitle: "Un cuento para leer esta noche",
  shelfIntro:
    "Abre un cuento y pasa las páginas. Todos están hechos con Embota.",
  age: (years) => `${years} años`,
  otherLanguage: "En inglés",
  idea: "La idea:",
  modes: { book: "Libro ilustrado", text: "Texto para leer en voz alta" },
  dandy: "Dandy, el dragón al que le rugía la barriga",
  dandyBlurb:
    "Dandy se comió la tarta. Luego, el pan. Y después, al panadero. ¿Cómo le pides perdón a todo un pueblo si lo tienes dentro de la barriga?",
  pdf: "PDF ilustrado",
  aloudPdf: "PDF para leer en voz alta",
  pages: "páginas",
  back: "Más cuentos",
  enlarge: "Ampliar página",
  controls: {
    previous: "Página anterior",
    next: "Página siguiente",
    page: "Página",
    cover: "Portada",
    open: "Leer a pantalla completa",
    close: "Cerrar",
  },
  questions: "Preguntas antes de empezar",
  answers: [
    [
      "¿Puedo usar un cuento que ya he escrito?",
      "Sí. Pega tu texto y selecciona «Usar mi manuscrito» para conservar tus palabras. Puedes revisar los diálogos y los textos breves de las viñetas antes de que se dibujen las ilustraciones.",
    ],
    [
      "¿Para qué edades puedo crear un libro?",
      "Elige una edad de 1 a 8 años. Prueba con unas pocas escenas sencillas para los más pequeños o con una aventura más larga para los mayores. Cada libro puede tener entre 1 y 20 páginas, además de la portada.",
    ],
    [
      "¿Puedo cambiar una sola ilustración?",
      "Sí. Abre la página, describe el cambio que quieres y compara el resultado con las versiones anteriores. También puedes editar los diálogos o mover una página sin volver a dibujar las ilustraciones.",
    ],
    [
      "¿Cómo imprimo mi cuento?",
      "Elige el PDF para imprimir. Incluye la portada y deja espacio de sobra en los bordes para recortar las páginas. Para leer en una tableta o en el ordenador, elige el PDF digital.",
    ],
  ],
  closing: "¿Qué pasa en tu cuento?",
  myBooks: "Mis libros",
};

export const copy = { en, es };
export type Locale = keyof typeof copy;
