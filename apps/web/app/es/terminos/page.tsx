import { Privacy } from "@/components/privacy";

export const metadata = {
  title: "Condiciones de uso · Embota",
  description:
    "Condiciones de uso, entrega digital y derecho de desistimiento en Embota.",
  alternates: { languages: { en: "/terms", es: "/es/terminos" } },
};

export default function Page() {
  return (
    <Privacy lang="es" page="terms" date="2026-12-28">
      <h1>Condiciones de uso</h1>
      <p>
        Embota está gestionado por CLIPIN FIT S.L., con domicilio en Calle
        Sevilla, 15, Coworking Jerez, 11402 Jerez de la Frontera, Cádiz, España.
        Puedes escribirnos a{" "}
        <a href="mailto:hola@clipin.fit">hola@clipin.fit</a>. Al usar Embota o
        realizar una compra, aceptas estas condiciones.
      </p>
      <h2>Qué ofrece Embota</h2>
      <p>
        Embota permite crear cuentos infantiles ilustrados en formato digital,
        entregados como archivos PDF descargables. También puedes comprar packs
        adicionales de redibujos y traducciones a otro idioma de tus cuentos de
        pago terminados. Embota ofrece únicamente archivos digitales y no
        imprime ni envía libros en papel.
      </p>
      <h2>Precios, pagos e impuestos</h2>
      <p>
        Cada plan, pack de redibujos y traducción corresponde a un pago único en
        euros, sin suscripción. Los precios mostrados incluyen los impuestos
        aplicables. Stripe procesa los pagos de forma segura. La muestra
        gratuita está limitada a una por cuenta verificada.
      </p>
      <h2>Entrega inmediata y derecho de desistimiento</h2>
      <p>
        La creación de cuentos, las traducciones y los packs de redibujos son
        contenidos digitales que no se prestan en soporte material. La ejecución
        comienza de inmediato al confirmarse el pago.
      </p>
      <p>
        Conforme a la normativa europea y española de defensa de los
        consumidores (artículo 103.m del Real Decreto Legislativo 1/2007), al
        marcar la casilla de consentimiento en la página de pago solicitas
        expresamente que la creación o entrega digital comience de inmediato y
        reconoces que pierdes el derecho legal de desistimiento de 14 días una
        vez iniciada la generación, o una vez utilizados los redibujos de un
        pack.
      </p>
      <p>
        Esto no afecta a tus derechos legales si el contenido digital no llega a
        entregarse. Si un fallo técnico impide completar tu pedido de pago, lo
        reintentaremos o te devolveremos el importe. Escríbenos a{" "}
        <a href="mailto:hola@clipin.fit">hola@clipin.fit</a> indicando tu pedido
        si necesitas ayuda.
      </p>
      <h2>Contenido generado con IA y ediciones</h2>
      <p>
        Los textos y las ilustraciones se generan mediante modelos de IA a
        partir de tus indicaciones y pueden presentar pequeñas imperfecciones
        visuales. Puedes editar el texto y volver a exportar el PDF gratis, así
        como usar los redibujos incluidos o comprados para cambiar
        ilustraciones. Las traducciones utilizan el texto guardado en el momento
        de la compra; los cambios posteriores en una edición no modifican la
        otra.
      </p>
      <h2>Tu contenido y derechos</h2>
      <p>
        Conservas la titularidad de las ideas, manuscritos y fotos que aportes.
        Entre tú y CLIPIN FIT S.L., puedes descargar, leer, imprimir y compartir
        tus libros terminados para uso personal o comercial, respetando la ley y
        los derechos de terceros.
      </p>
      <p>
        Debes tener permiso para usar los textos, nombres o fotos de referencia
        que subas. No envíes contenido ilegal, dañino, abusivo o que infrinja
        derechos de terceros. Los filtros automáticos pueden rechazar ciertas
        indicaciones o imágenes, incluidas fotos de personas reales o personajes
        protegidos.
      </p>
      <h2>Bibliotecas compartidas y cuentas</h2>
      <p>
        Las bibliotecas compartidas permiten a las personas invitadas leer y
        colaborar en los cuentos según los permisos definidos por el propietario
        o el autor. Los packs de redibujos pertenecen a la cuenta personal de
        quien los compra y no caducan mientras la cuenta permanezca activa. Al
        eliminar tu cuenta se borran definitivamente tu biblioteca personal y el
        saldo de redibujos no utilizado.
      </p>
      <h2>Privacidad y ley aplicable</h2>
      <p>
        Nuestra <a href="/es/privacidad">Política de privacidad</a> explica cómo
        tratamos los datos personales. Estas condiciones se rigen por la
        legislación española, sin perjuicio de las normas imperativas de
        protección al consumidor de tu país de residencia.
      </p>
    </Privacy>
  );
}
