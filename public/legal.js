export const documents = {
  terminos: {
    title: 'Términos y condiciones',
    sections: [
      ['Objeto y operador', 'Auto Artes, RIF J508126700, presenta una colección de papel ahumado, accesorios, iluminación y sonido. El portal operativo se destina al equipo autorizado. Nexus Hub es el proveedor del producto tecnológico. La razón social del operador se incorpora a la versión legal definitiva.'],
      ['Catálogo y precios', 'La colección, los precios y las imágenes de esta edición se ofrecen como demostración. La confirmación del servicio, disponibilidad, garantía, instalación y precio forma parte de la cotización comercial. Los equivalentes en bolívares aplican la tasa identificada en pantalla. El registro conserva la tasa del momento de la operación.'],
      ['Instalación y entrega', 'Antes de confirmar una instalación, Auto Artes verifica la compatibilidad con el vehículo y las reglas aplicables a visibilidad, alumbrado y circulación. Las notas internas documentan el trabajo y la entrega. Los reclamos y garantías se tramitan conforme a la cotización y a la normativa aplicable.'],
      ['Cuentas y uso permitido', 'La cuenta es personal. El equipo debe mantener sus credenciales en reserva, registrar información veraz y usar el portal para tareas autorizadas. Auto Artes puede suspender accesos ante cambios de función, cese de actividad o incidentes de seguridad.'],
      ['Registro de pagos', 'El módulo registra cobros, gastos y compras que el equipo reporta. El comprobante del medio de pago y los documentos fiscales se conservan según corresponda. Cada operación queda atribuida a la cuenta que la registra.'],
      ['Vigencia y consultas', 'La aceptación del personal guarda la versión y la fecha. Una modificación sustancial requiere una versión nueva y aceptación en el siguiente ingreso. El operador atenderá consultas y reclamos mediante su canal de atención y respetará las normas obligatorias aplicables.']
    ]
  },
  privacidad: {
    title: 'Política de privacidad',
    sections: [
      ['Datos y finalidad', 'El portal trata el usuario, el nombre visible y el perfil del equipo para autenticar accesos y atribuir operaciones. Los pedidos pueden incluir referencia del cliente, vehículo y notas de entrega. Los movimientos pueden incluir proveedor, importe y referencia del cobro. Se usan para gestionar pedidos, atención, conciliación y entrega.'],
      ['Minimización', 'Usa un código de cliente cuando baste. Limita las notas y referencias a la información indispensable. Evita adjuntar contraseñas, números completos de tarjeta, CVV, documentos de identidad y credenciales bancarias.'],
      ['Acceso y comunicación', 'Cada perfil ve los datos necesarios para su función. El conector consulta metadatos de un repositorio e identifica su rama. Los pedidos, las notas, los cobros y los gastos se conservan en el almacenamiento operativo.'],
      ['Sesión y conservación', 'La aplicación usa una cookie de sesión del mismo sitio. La sesión operativa vence por inactividad o al llegar su límite máximo. El operador debe documentar y aplicar plazos de conservación, borrado y copias de seguridad según obligaciones, garantías y necesidades de atención.'],
      ['Derechos y canal de atención', 'Puedes solicitar acceso, corrección o supresión, cuando corresponda, mediante el canal que informe Auto Artes. El operador puede verificar tu identidad y conservar información cuando exista una obligación aplicable.']
    ]
  },
  seguridad: {
    title: 'Política de seguridad',
    sections: [
      ['Identidad y accesos', 'Ventas registra pedidos y notas de entrega. Caja consulta saldos y registra cobros, gastos y compras. Administración gestiona cuentas, tasas y la conexión al repositorio. Las cuentas son personales. Administración debe deshabilitar oportunamente las de personas que dejen de requerir acceso.'],
      ['Protección técnica', 'El servidor cifra los registros operativos con AES-256-GCM y valida su integridad antes de leerlos. Las contraseñas se derivan con scrypt y sal individual. El modo operativo exige un origen HTTPS configurado y usa cookies HttpOnly, SameSite y Secure. El servidor aplica permisos por operación y limita intentos de inicio de sesión.'],
      ['Credenciales y respaldos', 'El operador custodia la llave de cifrado y las credenciales de despliegue. Mantiene el respaldo de la base y la recuperación de la llave bajo accesos separados. El servidor cifra el token de acceso registrado desde el panel y lo usa para consultar metadatos del repositorio configurado. El repositorio se reserva para código, archivos públicos y metadatos del repositorio.'],
      ['Incidentes y cambios', 'Si sospechas un acceso indebido, informa al responsable de Auto Artes con fecha y descripción general. El responsable revisa accesos, preserva evidencia y revoca credenciales comprometidas. La recuperación de respaldos y los cambios de permisos se prueban antes de operar.'],
      ['Entorno de demostración', 'Los usuarios de ejemplo son compartidos para evaluación. Usa pedidos ficticios en esta edición. Para atender clientes reales configura cuentas propias, despliegue HTTPS, respaldo y custodia de llaves.']
    ]
  }
}
