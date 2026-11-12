CONTEXTO DE DESARROLLO

todos los archivos que te pide que guardes colocalos en ./configuracion/ si no existe esta carpeta creala

	1.Nuevos cambios: 
En todos los modulos de consulta y de analisis, donde se muestra otros tecnicos, ahora se debe dirigir como tecnicos de campo, en vez de otros tecnicos.

El inicio de session, tendra 2 roles (administrador y user), el administrador puede crear los usuario, ellos no se pueden registrar solos, el administrador le otorga el password, el usuario no puede cambiarla, administrador puede cambiar su password cuando desee, en el primer inicio y solo en el primer inicio el software le pedira cambiar su password automaticamente, ya que el software le entregara una por default. Al iniciar session exista la opcion de olvide la contrasena, en tal caso debe enviarse un correo al email institucional que el administrador coloque, en dicho correo se le preguntara si desea cambiar el password, en tal caso el software le permitira colocar un nuevo password. Flujo:
olvide password -> coloque email -> mensaje a dicho email -> acepta las condiciones -> registrar nuevo password. Esto debe ser en hotreload es decir que aunque no recargue la pagina si ya acepto las condiciones el software automaticamente debe dar la opcion de cambio de password.

Administrador tendra apartado de usuarios y perfil, en usuario puede ver la lista de usuario que pueden usar el software, podra inhabilitar, editarlos o crearlos. Si los inhabilita, la informacion que el usuario registro no se eliminara, lo unico que hara es que ese usuario no podra ingresar a su usuario, en el momento que lo deshabilite automaticamente se le cerrara session al usuario a quien se deshabilito, se podra habilitar cuando el administrador desee, y el usuario podra ver la informacion que ya tenia. En perfil, el administrador puede personalizar su usuario,
Administrador puede ver los registros de todos, usuario solo el de el.



2. El software debe tener colores profesionales, combinaciones en base al circulo cromatico, interacciones pasivas pero funcionales, como ventanas emergentes de cargar al iniciar session, cambiar de modulo, al guardar, filtrar, etc. Transiciones de aparecer y desvanecer al scrollear en las pantallas, resposividad en 3 niveles, medida comun de celular (6,2''), monitor 14'' y 16''. botones dinamicos (resaltar boton al pasar el cursor, cambio de forma del cursor, esquinas redondeadas), modulos dinamicos, secciones dinamicas, cards dinamicas, datagrids dinamicos, etc. Manejo de fondo oscuro o claro. Modo oscuro colores que resalten mas las secciones y modulos, modo claro mas calido pero que siempre se diferencie las secciones y modulos. Manejo de iconos en donde realmente se necesitan para un flujo de trabajo. 
Basate en la skill UI UX pro max proporcionada para generar el contexto de como el software va entregar la experiencia de usuario de la mejor manera. En este archivo, explica que colores aconsejas, que librerias aconsejas, etc. Siempre conforme te guia la skill.

3. El software tendra como icono y logo, la imagen que esta en /public

4. El software tendra el apartado de CADE y de PSDEL, los administradores de cada apartado se asignaran predeterminadamente en el desarrollo del software. ESTOS YO LOS COLOCARE EN ENV, por lo que al llegar a este punto debes solicitarmelos.

5. En el encabezado aparte de mostrar el nombre del perfil y de su rol, Tambien se mostrar en que apartado esta, si en PSDEL o en CADE. Ninguno puede ver la informacion del otro apartado.

6. Al iniciar session se mostrar una pantalla de carga con transiciones y dinamismo que dira.
"BIENVENIDO DE NUEVO [NOMBRE DE USUARIO], ESPERA POR FAVOR MIENTRAS CARGAMOS TODO PARA QUE EMPIECES A TRABAJAR COMO SE DEBE!!" abajo un icono dinamico saludando y abajo de esto una barra de carga, esta pantalla va durar 10-15 segundos, mientras se cargan todos los modulos

	2. tecnologias de desarrollo:
El software, sera un software web, se construira con 
Frontend: Tailwind, NextJS y librerias que creas necesarias para un desarrollo mas preciso
Backend: NExtJS, JWT, tecnologia para el manejo de correos, manejo de cookies para que no existan inyecciones que eleven la jerarquia de usuario, manejo de validaciones, manejo de errores, manejo contra de inyecciones JS,HTML, SQL.
BB: PostgreSQL
Despliegue: El Software se debe construir para un entorno de servidor local, quienes se comuniquen con el servidor, podran entrar al software, desde 192.168.0.12:8100. Esto debes dejarlo para el final, ya cuando este el desarrollo casi completo;
Cualquier otro aspecto o tecnologia que veas necesaria debes preguntarme y no asumir que es buena opcion de uso.
En los package.json debes usar la ultima version estable de cada tecnologia y prohibir que se actualice solo es decir quitar el ^.



ESTA INFORMACION NO ES PARA QUE INICIES A DESARROLLAR, ES PURAMENTE PARA CONTEXTO DE DESARROLLO