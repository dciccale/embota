import { Privacy } from "@/components/privacy";

export const metadata = {
  title: "Política de privacidad · Embota",
  description:
    "Cómo trata Embota los datos de tu cuenta, cuentos, fotos y bibliotecas compartidas.",
  alternates: { languages: { en: "/privacy", es: "/es/privacidad" } },
};

export default function Page() {
  return (
    <Privacy lang="es">
      <h1>Política de privacidad</h1>
      <p>
        CLIPIN FIT S.L. es responsable del tratamiento de los datos personales
        en Embota. Puedes escribirnos a{" "}
        <a href="mailto:hola@clipin.fit">hola@clipin.fit</a> o a Calle Sevilla,
        15, Coworking Jerez, 11402 Jerez de la Frontera, Cádiz, España.
      </p>
      <h2>Tu cuenta y el acceso con Google</h2>
      <p>
        Usamos Clerk para iniciar sesión y proteger tu cuenta. Puedes usar tu
        correo o elegir Google. Si eliges Google, Google comparte con Clerk para
        Embota tu identificador de cuenta, correo y datos básicos de perfil,
        como el nombre y la foto. Usamos estos datos para identificarte, mostrar
        tu perfil y gestionar el acceso a tus bibliotecas. Embota no solicita
        acceso a Gmail, Drive ni a tus contactos.
      </p>
      <p>
        Necesitas una cuenta para guardar tu trabajo. Usamos cookies y
        almacenamiento del navegador para la sesión, las preferencias y los
        enlaces de invitación. Si inicias sesión para pagar un Mini, esta
        pestaña conserva tus respuestas hasta que se guarde el borrador o
        cierres la pestaña. Puedes desvincular Embota desde tu{" "}
        <a href="https://myaccount.google.com/connections">cuenta de Google</a>.
        Esto no elimina tus libros de Embota.
      </p>
      <h2>Cómo protegemos y compartimos los datos de usuario de Google</h2>
      <p>
        Google te identifica mediante OAuth. Tu contraseña de Google se queda en
        Google. Clerk guarda la cuenta vinculada y tu perfil. Clerk envía a
        Embota una credencial firmada con tu identificador de usuario, nombre,
        correo y estado de verificación. Convex comprueba la credencial y guarda
        tu identificador, nombre visible y correo verificado para gestionar tus
        bibliotecas e invitaciones. Usamos Plunk para enviar invitaciones y
        avisarte por correo cuando tu cuento de pago esté listo. El enlace del
        correo abre tu cuento cuando inicias sesión.
      </p>
      <p>
        Usamos HTTPS para cifrar los datos en tránsito. Antes de mostrar los
        datos de una biblioteca comprobamos la pertenencia y los permisos. En
        una biblioteca compartida, los miembros pueden ver tu nombre. Los
        propietarios y administradores también pueden ver tu correo. No vendemos
        datos de usuario de Google ni los usamos para publicidad o para entrenar
        modelos de IA. Usamos estos datos conforme a la{" "}
        <a href="https://developers.google.com/terms/api-services-user-data-policy">
          Política de Datos de Usuario de los Servicios de las API de Google
        </a>
        , incluidos sus requisitos de uso limitado.
      </p>
      <p>
        Conservamos el perfil vinculado mientras tu cuenta de Google esté
        conectada. Para borrar tu perfil de Embota y tu biblioteca personal,
        elimina tu cuenta de Embota o escribe a{" "}
        <a href="mailto:hola@clipin.fit">hola@clipin.fit</a>. El apartado de
        conservación explica qué registros pueden permanecer.
      </p>
      <h2>Cuentos e ilustraciones</h2>
      <p>
        Para crear y exportar tus libros tratamos tus instrucciones,
        manuscritos, descripciones de personajes, fotos de referencia
        opcionales, cambios, ilustraciones y archivos PDF. OpenAI ayuda a
        escribir y revisar cuentos y a comprobar las imágenes. Google Cloud
        Vertex AI crea ilustraciones a partir de textos e imágenes de
        referencia. Estos servicios reciben el contenido necesario para cada
        tarea. No enviamos tu perfil de acceso de Google al solicitar la
        creación de un libro.
      </p>
      <p>
        Siempre que puedas, usa nombres ficticios. Evita los datos sensibles.
        Incluye datos o fotos de otras personas solo si tienes permiso para
        usarlos. Ten especial cuidado con los nombres y las fotos de menores.
      </p>
      <h2>Bibliotecas compartidas</h2>
      <p>
        Los miembros pueden ver los libros de su biblioteca compartida y datos
        que identifican a los colaboradores, como sus nombres. Quien te invita
        facilita tu correo para que podamos asociar la invitación a una cuenta
        verificada. Eliminamos periódicamente las invitaciones caducadas. Los
        miembros pueden conservar copias de los libros que descarguen.
      </p>
      <h2>Cómo funciona Embota</h2>
      <p>
        Vercel aloja la web. Convex guarda los registros de cuentas y libros en
        Irlanda. Cloudflare R2 almacena los archivos. Si haces una compra,
        Stripe procesa los datos de pago. Conservamos las referencias de los
        pedidos, los precios y el estado del pago.
      </p>
      <p>
        Tratamos los datos de cuentas, libros y pedidos para prestar el servicio
        que solicitas en virtud del contrato. Tenemos un interés legítimo en
        gestionar invitaciones, proteger Embota, prevenir abusos y diagnosticar
        errores. Para ello podemos tratar direcciones IP, información del
        dispositivo, registros de uso y datos de pruebas gratuitas. Conservamos
        los datos de facturación por obligación legal.
      </p>
      <h2>Transferencias internacionales</h2>
      <p>
        Los proveedores pueden tratar datos fuera del Espacio Económico Europeo,
        incluso en Estados Unidos. Según el destino y el proveedor, las
        garantías pueden incluir una decisión de adecuación de la UE o cláusulas
        contractuales tipo. Puedes pedirnos más información o una copia de las
        garantías aplicables.
      </p>
      <h2>Conservación de los datos</h2>
      <p>
        Conservamos tu cuenta mientras esté activa y tus libros hasta que los
        elimines o cierres la biblioteca. Al eliminar tu cuenta se inicia el
        borrado de tu biblioteca personal y tu perfil. Los libros compartidos
        pueden permanecer con otros miembros. Guardamos algunos identificadores
        para evitar que se reutilicen sesiones eliminadas o se repitan pruebas
        gratuitas. Los registros y las copias de seguridad pueden permanecer
        hasta su renovación. Conservamos los datos de transacciones y
        reclamaciones durante los plazos legales y de prescripción aplicables.
      </p>
      <h2>Tus derechos</h2>
      <p>
        Escribe a <a href="mailto:hola@clipin.fit">hola@clipin.fit</a> para
        solicitar el acceso, la rectificación, la supresión, la limitación o la
        portabilidad de tus datos, o para oponerte al tratamiento basado en
        intereses legítimos. Cuando la base sea tu consentimiento, puedes
        retirarlo en cualquier momento sin que afecte al tratamiento anterior.
        Puedes reclamar ante la autoridad de protección de datos de tu lugar de
        residencia o la{" "}
        <a href="https://www.aepd.es/">
          Agencia Española de Protección de Datos
        </a>
        .
      </p>
    </Privacy>
  );
}
