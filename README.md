# CPAD · Módulo web de asistencia y planilla del personal obrero

Proyecto del curso **Prácticas Pre-Profesionales (DD291)** de Ingeniería de Sistemas, Universidad Autónoma del Perú, Ciclo IX (2026).
Practicante: Jhonn Viequier Lindo Barrientos · Empresa: COEZ PERÚ E.I.R.L. · Obra de prueba: I.E. N.° 0159, San Juan de Lurigancho.

El módulo reemplaza la transcripción manual del tareo de obra y el cálculo de la planilla semanal en hoja de cálculo
por un sistema web con base de datos, conforme al régimen de construcción civil.

## Metodología y versiones por sprint

Scrum con un Sprint 0 de análisis (semanas 1 a 3) y sprints de dos semanas. Cada semana de desarrollo deja una versión publicada como rama del repositorio:

| Versión | Sprint · semana | Entregable |
|---|---|---|
| [v0.1.0](../../tree/v0.1.0) | Sprint 1 · semana 4 | Base de datos PostgreSQL y API REST de maestros (trabajadores, obras, categorías, especialidades); 12 pruebas |
| [v0.2.0](../../tree/v0.2.0) | Sprint 1 · semana 5 | Carga masiva del padrón e instalación automatizada de la base; 16 pruebas |
| [v0.3.0](../../tree/v0.3.0) | Sprint 2 · semana 6 | Tareo diario con cálculo de horas y sobretiempo e interfaz web (React, Vite, Tailwind CSS); 23 pruebas |
| [v0.4.0](../../tree/v0.4.0) | Sprint 2 · semana 7 | Resumen y cierre de la asistencia semanal, rediseño visual y regla del almuerzo («de corrido»); 29 pruebas |
| [v0.5.0](../../tree/v0.5.0) | Sprint 3 · semana 8 | Motor de cálculo de la planilla semanal, validado contra 11 boletas reales; 33 pruebas |
| [v0.6.0](../../tree/v0.6.0) | Sprint 3 · semana 9 | Depósito calculado desde la asistencia (sueldo semanal y horas extras), adelantos y pantalla de planilla; 38 pruebas |
| [v0.7.0](../../tree/v0.7.0) | Sprint 4 · semana 10 | Boletas en PDF con el formato de la empresa (HU10), datos de boleta del trabajador y del empleador; 41 pruebas |
| [v0.8.0](../../tree/v0.8.0) | Sprint 4 · semana 11 | Registro de la planilla e historial de boletas (HU12); importación del padrón desde el Excel de la empresa (HU11, primera parte); 46 pruebas |
| [v0.8.1](../../tree/v0.8.1) | Sprint 4 · semana 11 | Importación de semanas pagadas al historial (HU11); horas extras de la semana siguiente («semana adentro»); DSCTO fuera de la boleta; 48 pruebas |
| [v0.8.2](../../tree/v0.8.2) | Sprint 4 · semana 11 | Plantilla oficial en Excel para importar la planilla semanal, descargable desde la pantalla de importación |
| [v0.9.0](../../tree/v0.9.0) | Sprint 5 · semana 12 | Usuarios y roles con inicio de sesión (HU14) y costo de mano de obra por obra (HU13) |
| [v0.10.0](../../tree/v0.10.0) | Sprint 5 · semana 13 | Sistema preparado para publicarse en la nube: función de Vercel, base en Supabase con migración automática (HU15) |
| [v0.11.0](../../tree/v0.11.0) | Sprint 6 · semana 14 | Planilla mensual de empleados con AFP/ONP, gratificaciones y renta de 5ta (HU18); tramas de SCTR y Vida Ley para renovación e inclusión (HU17); panel de la obra; ficha completa del trabajador |
| [v1.0.0](../../tree/v1.0.0) | Sprint 6 · semana 15 | Release 1.0: pruebas de aceptación con el Product Owner (19/12/2026) y paso a producción en Vercel y Supabase |
| [v1.1.0](../../tree/v1.1.0) | Mantenimiento en producción | Alta y edición de obras (con su semana 1) y carga masiva de trabajadores con la plantilla de CPAD en Excel; 66 pruebas |
| [v1.2.0](../../tree/v1.2.0) | Mantenimiento en producción | Cese (fecha y motivo) y reingreso con nueva fecha de ingreso, historial de periodos laborales; la categoría del peón se llama PEON; 69 pruebas |

## Estructura

- `cpad-api/`: API REST en Node.js 22 con Express 5 sobre PostgreSQL (esquema en `db/schema.sql`, pruebas en `test/`).
- `cpad-web/`: interfaz web en React 19 con Vite y Tailwind CSS.

## Ejecutar las pruebas

```bash
cd cpad-api
npm install
npm test        # levanta un PostgreSQL temporal y ejecuta las pruebas automatizadas
```

## Ejecutar en desarrollo

```bash
cd cpad-api && npm run dev:db                 # PostgreSQL local en el puerto 54331
DATABASE_URL=postgres://cpad:cpad@localhost:54331/cpad npm run db:setup
DATABASE_URL=postgres://cpad:cpad@localhost:54331/cpad npm start   # API en el puerto 3000
cd ../cpad-web && npm install && npm run dev  # interfaz en http://localhost:5173
```

Los datos personales de los trabajadores de la obra no se publican en este repositorio.

## Publicación en la nube (HU15)

La interfaz se publica en Vercel como sitio estático y la API como una función sin servidor (`api/index.js`); la base de datos es PostgreSQL en Supabase. La configuración está en `vercel.json`.

1. En Supabase, crear el proyecto (región América; quedó en us-west-2, Oregón) y copiar la cadena de conexión del *pooler* de transacciones (puerto 6543).
   La región de las funciones de Vercel (`regions` en `vercel.json`) debe ser la misma zona de la base: `pdx1` para us-west-2.
2. En Vercel, importar este repositorio y definir las variables de entorno:
   - `DATABASE_URL`: la cadena de conexión de Supabase.
   - `CPAD_ADMIN_CLAVE`: la clave inicial del usuario `admin` (mínimo 8 caracteres, con letras y números).
3. Desplegar. En la primera solicitud la función crea las tablas y los datos maestros, y el usuario `admin`.

Las credenciales nunca se guardan en el repositorio: solo existen como variables de entorno en Vercel.
