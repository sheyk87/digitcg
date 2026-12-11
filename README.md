# ◆ DigiTCG Online — Simulador Web Multijugador (Full Sandbox Autoritativo)

![PHP](https://img.shields.io/badge/PHP-8.5.13-777BB4?logo=php&logoColor=white)
![MySQL](https://img.shields.io/badge/MySQL%20%2F%20MariaDB-8.0%2B%20%7C%2010.4%2B-4479A1?logo=mysql&logoColor=white)
![JavaScript](https://img.shields.io/badge/Vanilla%20JS-ES6%20Modules-F7DF1E?logo=javascript&logoColor=black)
![Security](https://img.shields.io/badge/Seguridad-OWASP%20Top%2010-10B981)
![Dependencies](https://img.shields.io/badge/Dependencias%20Externas-0-00D4FF)

**DigiTCG Online** es una plataforma web multijugador completa para jugar **Digimon Card Game** 100% en el navegador. Combina un motor **Full Sandbox Autoritativo** con estricta **Niebla de Guerra (Fog-of-War)**, economía progresiva con **Tienda de Sobres (% por rareza y foil)**, mercado de cartas individuales, **desarme y mejora global de rarezas (6 shaders distintos)**, **misiones, logros y medallas**, emparejamiento competitivo **Ranked (MMR/Elo)**, **Salas Privadas por código**, enciclopedia completa (+5.200 cartas y Tokens oficiales), visor integrado de reglamentos en PDF y **Panel de Administración 360° con KPIs interactivos**.

Está diseñado y optimizado nativamente para **PHP 8.5.13** con **cero dependencias externas** (`Pdo\Mysql` nativo, `Random\Randomizer` criptográfico en C, atributos `#[\NoDiscard]` y `#[\SensitiveParameter]`, operador pipe `|>`, Vanilla JS ES6 y CSS3 con aceleración GPU), por lo que puede alojarse fácilmente tanto en **hosting compartido con selector MultiPHP 8.5 (cPanel / Plesk / Hostinger / DirectAdmin)** como en un **VPS propio**, sin requerir demonios de Node.js ni servidores WebSocket externos.

---

## ✨ Características Principales

### ⚔️ 1. Tablero Interactivo Full Sandbox Autoritativo
- **Estado 100% autoritativo en servidor y Niebla de Guerra real:** Ningún cliente puede manipular resultados ni espiar cartas ocultas. El servidor proyecta únicamente las cartas visibles para cada jugador (el orden del mazo, Digi-Eggs y cartas boca abajo de Seguridad o Mano rival nunca viajan al navegador contrario).
- **Preparación y Mulligan reglamentario:** Sorteo criptográfico (`CSPRNG`) del Turno 1, robo inicial de 5 cartas, decisión individual de **Conservar Mano** o realizar **1 Mulligan**, y despliegue automático de las 5 cartas de Seguridad.
- **Medidor de Memoria Oficial (`10 ← 0 → 10`), Botones Rápidos y Fases:** Barra central interactiva para ajustar la memoria exacta en un clic, botones rápidos relativos de pago/ganancia (`-1, -2, -3, -4, +1, +2`), control de fases (*1. Activar, 2. Robar, 3. Crianza, 4. Principal*) y menú de **Pasar Turno** (manteniendo la memoria actual o dejando al rival en 3).
- **Paleta Fija de 30 Badges por Color y Modificadores Firmados (`±X DP` y `±Sec.A`):**
  - Las cartas entran limpias al campo como en el juego físico y el jugador puede activar/desactivar manualmente hasta **12 badges simultáneos por unidad**, cada uno codificado con su propio color semántico y fijo hasta desactivarlo (`BLOCKER`, `PIERCING`, `JAMMING`, `REBOOT`, `RUSH`, `RAID`, `BLITZ`, `ALLIANCE`, `COLLISION`, `VORTEX`, `OVERCLOCK`, `RETALIATION`, `PROGRESS`, `BARRIER`, `DECOY`, `ARMOR PURGE`, `EVADE`, `FORTITUDE`, `SCAPEGOAT`, `ICECLAD`, `IMMUNE`, `NO ATACA`, `NO BLOQUEA`, `STUN`, `NO EVO`, `DP PROT.`, `ACE`, `DELAY`, `SAVE` y `LINK`).
  - Al aplicar un modificador de DP (ej. `+3000` sobre un Digimon de `7000 DP`), la carta muestra en mesa **tanto el DP total calculado (`10000 DP`) como el badge explícito firmado (`+3000 DP` en verde o `-2000 DP` en rojo)**, además del badge `💥 SEC +1` / `SEC -1`.
- **Gestión completa de Pilas, Digievolución y Mecánicas Avanzadas Oficiales:**
  - *Hatch* de Digi-Eggs (al tope o inspeccionando/barajando el **Digi-Egg Deck**) y promoción desde el **Breeding Area** al **Battle Area**.
  - Separación automática en campo entre la fila principal de **Digimon** y la fila de soporte para **Tamers / Options con `<Delay>`**.
  - **Digievolución estándar** (con o sin robo), **🧬 DNA Digivolve / Jogress** (fusionando 2 pilas del Battle Area en el orden oficial de colores, entrando activo sin mareo de invocación y robando +1), **⚡ DigiXros / Assembly** (seleccionando materiales de Mano, Campo, Tamers o Trash), **Save / Mind Link debajo de Tamers** y conexión lateral **`🔗 <Link>`** (*Appmon*, sumando automáticamente `+link_dp` y reemplazando enlaces previos según reglamento).
  - **`<De-Digivolve 1..4>`** (deteniéndose automáticamente si no quedan fuentes o al llegar a `Lv.3`), **extracción rápida de fuentes superiores o inferiores**, devolución a mano/mazo/seguridad (incluyendo seguridad boca arriba y enviando fuentes/links al Trash), eliminación completa de pila y atajo rápido de **`⚠️ Pagar <Overflow -3 / -4>`** en cartas `ACE`.
- **Mazo Principal (Top 5 / Top X, Búsqueda Verificada y Ordenamiento) y Mano:**
  - Acciones rápidas de **Revelar Top 5 / Top X (`1..10`)**, **Mirar en privado Top 5 / Top X**, **Barajar Mazo**, buscador de mazo completo con filtro en vivo y acción en 1 clic **`👁️ Mostrar al Rival, Llevar a Mano y Barajar`**, más modal de **ordenamiento exacto (`1.º, 2.º, 3.º...`)** al devolver cartas reveladas o inspeccionadas al fondo/tope del mazo o seguridad.
  - **Descarte aleatorio criptográfico (`CSPRNG`)** de la propia mano (`🎲 Descartar 1 al Azar`).
- **Señalización Táctica Rival (`🎯 Opción A`), Efectos Globales y Mejoras Visuales:**
  - **Anti-Griefing competitivo:** Cada jugador modifica únicamente sus propias cartas; al hacer clic en cualquier unidad o fuente de evolución rival se despliega **`🎯 Señalar Objetivo`** (*Eliminar, -DP, Quitar fuente, De-Digivolve, Suspender/Stun*), proyectando una mira animada en ambas pantallas y registrándolo en el historial.
  - **Tira de Efectos Globales Activos (`🌐 +Efecto`):** Recordatorios compartidos en mesa para efectos de turno o manta (*"Security Digimon -3000 DP"*, *"Rivales no activan [On Play]"*, etc.).
  - **Claridad visual superior:** Franja **HUD rápida en todas las cartas visibles** (tuyas y del rival, con puntos de **Color**, **Nivel/Tipo**, **Play Cost `P:X`**, **Evo Cost `E:X` / `E:X*`**, **DP efectivo en vivo** en blanco/verde/rojo y etiqueta **`⚡ACE`**, configurable en `⚙️ Configuración`), panel lateral derecho que lista automáticamente todos los **Efectos Heredados (`ESS`) acumulados** debajo de cualquier pila y sus cartas `<Link>`, **miniatura real de la carta superior en el Trash**, **barras de color reales** por cada fuente de evolución apilada, indicador sutil **`💤` de mareo de invocación** (oculto si tiene `RUSH`/`VORTEX`), flechas SVG de ataque/bloqueo, dado (`1d6`), moneda, chat rápido y avisos sonoros (*Web Audio API*).
- **Reloj de turno dinámico (05:00 minutos por defecto · configurable por modo):** Sincronizado con el servidor y mantenido en segundo plano mediante un *Web Worker* dedicado (evitando falsos avisos de desconexión si una ventana pierde el foco). Por defecto otorga **5 minutos por turno** y **pasa el turno automáticamente** al agotarse el tiempo, pudiendo configurarse desde el Panel Admin tanto el tiempo como la acción (*Pasar turno* o *Conceder victoria*) de forma independiente para **Sala Privada**, **Casual** y **Ranked**.

### 🪙 2. Los 19 Tokens Oficiales Integrados
- Incluye las **19 fichas oficiales de Token** (`TOKEN-01` al `TOKEN-19`: *Token Genérico, Diaboromon, Amon of Crimson Flame, Umon of Blue Thunder, Gyuukimon, Fujitsumon, KoHagurumon, Familiar, Volée & Zerdrücken, Pipe Fox, WarGrowlmon, Taomon, Rapidmon, Uka no Mitama, Atho René & Por, Petrification, Hinukamuy, Kotenken y Paishu*).
- **En la Biblioteca (Enciclopedia):** Pueden buscarse por nombre, número, color, efecto o con el filtro rápido de Tokens (quedando excluidos automáticamente del armado de mazos para cumplir las reglas oficiales).
- **En Partida (`✨ Tokens`):** Buscador visual instantáneo para invocar de 1 a 5 copias en **tu propio Battle Area** o en el **Battle Area del rival** (ideal para efectos como *Fujitsumon* o *Petrification*), entrando activos o suspendidos. Al salir del campo se eliminan automáticamente del juego y no permiten digievolucionar encima.

### 🌐 3. Modos de Juego y Actividad en Vivo (Login Público y Lobby)
- **3 Modos Online:**
  - **⚔️ Partida Casual:** Emparejamiento abierto sin arriesgar MMR; otorga `+50 🪙` por victoria (`+15 🪙` por participación limpia) y permite rehabilitar el historial de conducta.
  - **🏆 Partida Ranked:** Emparejamiento competitivo progresivo por cercanía de MMR (`±150` inicial, ampliándose cada 10s); otorga `+100 🪙` por victoria y ascensos/descensos dinámicos de división.
  - **🔑 Sala Privada por Código:** Creación e ingreso mediante código único de 6 caracteres para jugar con amigos o torneos (no altera el MMR ni los porcentajes competitivos).
- **Monitor en Vivo tanto en Pantalla de Login como en Lobby:**
  - En la **pantalla de Login (sin iniciar sesión)** se visualizan en tiempo real los **Jugadores Online**, **Partidas Casual y Ranked en curso y finalizadas**, la lista de duelos activos y las **últimas 10 partidas finalizadas** con estado y MMR coloreado por división, manteniendo los nombres de los jugadores **no cliqueables** por privacidad hasta iniciar sesión.
  - Una vez autenticada la sesión en el **Lobby**, cualquier jugador de las listas en vivo o del historial es cliqueable para inspeccionar su perfil público.

### 🛡️ 4. Reconexión (2 Minutos), Anti-Abandonos y Partida Única
- **Una única partida activa por jugador:** El servidor bloquea iniciar nuevas partidas desde otras pestañas o navegadores mientras exista una partida en curso, ofreciendo volver a ella, rendirse o abandonarla.
- **Ventana de reconexión de 02:00 minutos:** Si a un jugador se le cierra el navegador o pierde la conexión, dispone de **2 minutos exactos** para volver a entrar y retomar el duelo; el reloj de turno queda pausado durante la espera.
- **Aviso al rival y salida libre sin penalización:** En cuanto un jugador abandona la sala o se desconecta, su oponente recibe una alerta inmediata indicando que quedó solo en la sala junto al contador de 2 minutos. El rival puede esperar para ganar automáticamente o pulsar **`🚪 Abandonar Partida (Sin Penalización)`**, cerrando la sala con **cero impacto** en sus estadísticas y MMR.
- **Sistema de sanciones en Ranked por historial de abandonos:**
  - Usar **`🏳️ Rendirse`** concede la victoria limpiamente sin sanción de conducta.
  - **Abandonar la sala** o **no reconectarse en 2 minutos** acumula niveles de sanción activa que bloquean jugar **Ranked**:
    - `1 abandono`: Advertencia de Juego Limpio.
    - `2 abandonos`: Bloqueo de Ranked por **30 minutos**.
    - `3 abandonos`: Bloqueo de Ranked por **2 horas**.
    - `4 abandonos`: Bloqueo de Ranked por **24 horas**.
    - `5+ abandonos`: **Bloqueo indefinido de Ranked** hasta rehabilitar la conducta.
  - **Rehabilitación:** Cada **3 partidas Casuales** completadas limpiamente (sin desconexión ni abandono) reducen en `-1` el nivel de sanción activo.

### 🏅 5. Sistema MMR, Carteles de Fin de Partida y Resumen Estadístico
- **Fórmula Elo ($K = 32$, base `1000 MMR`, mínimo `100 MMR`)** y **6 Divisiones con color propio:**
  - `In-Training` (`< 950`) · `Rookie` (`950–1049`) · `Champion` (`1050–1149`) · `Ultimate` (`1150–1249`) · `Mega` (`1250–1399`) · `Ultra / Soberano` (`1400+`), además de títulos equipables desbloqueables por victorias y MMR máximo.
- **Carteles de Victoria / Derrota y Resumen Completo:** Al concluir cualquier duelo se despliega el cartel animado del resultado junto con la duración exacta, turnos jugados, progresión de MMR y división de ambos jugadores, y una **tabla comparativa Tú vs Rival** con jugadas totales, cartas/tokens desplegados, digievoluciones, ataques, bloqueos, seguridades reveladas, cartas robadas y estado final de zonas.

### 🗂️ 6. Colección Progresiva, Tienda de Sobres, Rarezas, Misiones y Administración
- **3 Consumibles y Colección Inicial:**
  - **🪙 Monedas (`coins`):** Ganadas en duelos Casual/Ranked, misiones, logros y ascensos de división; sirven para comprar sobres o cartas específicas.
  - **💎 Puntos de Desarme (`dismantle_points`):** Obtenidos al desarmar copias excedentes (`5.ª` copia en adelante), misiones y ascensos; permiten mejorar globalmente la rareza visual de las cartas.
  - **📦 Sobres Gratis (`free_packs`):** Otorgados al subir por primera vez a nuevas divisiones Ranked y por hitos/logros; canjeables por sobres de 12 cartas del Set elegido.
  - Al registrar una cuenta se crea automáticamente su **Mazo de Inicio** y se acreditan únicamente esas cartas en rareza `C` (mate sin foil).
- **🏪 Tienda Digital, Apertura de Sobres (% por Rareza) y Compra Individual:**
  - **Sobres por Expansión (`250 🪙` o `1 📦` · 12 cartas):** Cada carta se sortea mediante `CSPRNG` ponderado tanto por **rareza de catálogo** (`C` 62%, `U` 23%, `R` 11%, `SR` 3.4%, `SEC` 0.6%) como por probabilidad independiente de **acabado Foil directo** (`C` 86.50%, `U` 9.00%, `R` 3.20%, `SR` 1.00%, `SEC` 0.25%, `SP` 0.05%). Muestra el progreso de cartas únicas por cada Set (ej. `50 / 120`, contando copias repetidas como `1`).
  - **Mercado de Cartas Específicas (Singles):** Filtrado multicriterio completo con precio escalado según la rareza base de la carta (`C: 90 🪙` hasta `SEC: 1800 🪙`) más recargo opcional si se elige comprar directamente con acabado Foil superior (`U` a `SP`).
  - **Protección de Playsets (`>= 5` copias) y Mejora Global:** Está prohibido vender o desarmar cartas con `4` o menos copias; solo el excedente desde la `5.ª` copia puede venderse o desarmarse. Mejorar la rareza de una carta (`C → U → R → SR → SEC → SP`) mejora **todas las copias** que posea el jugador.
- **✨ 6 Efectos de Rareza Únicos y Visor Interactivo en Configuración:**
  - Cada grado visual tiene su propio shader óptico diferente (`C` mate sin foil, `U` barrido láser esmeralda, `R` cromo plateado diagonal, `SR` holograma arcoíris con trama diamante, `SEC` oro líquido imperial con destellos estelares y `SP` matriz cyber-neón cian/magenta), con un **Visor Interactivo 3D** integrado en `⚙️ Configuración`.
- **🗂️ Editor de Decks vs 📖 Enciclopedia vs 👤 Perfil:**
  - **Editor de Decks:** Indica cuántas copias posee el jugador en cada carta (`Posees: xN`), muestra en **escala de grises** las cartas faltantes (`x0`) con botón directo **`🛒 Comprar`** y valida en servidor que el mazo solo utilice copias poseídas.
  - **Enciclopedia (Biblioteca):** Muestra todo el catálogo a color normal de consulta (sin conteo de posesión, sin grises ni botones de compra).
  - **Perfil de Tamer y Misiones/Medallas:** Permite destacar hasta **3 Cartas Favoritas** (restringidas a cartas poseídas, renderizadas con su rareza desbloqueada), exhibe **Logros y Medallas** (*Bronce, Plata, Oro, Platino y Soberano*), títulos progresivos y misiones diarias/semanales.
- **🛡️ Panel de Administración Completo (`admin`):**
  - **10 KPIs Interactivos en tiempo real:** Clic en cualquier métrica (*Jugadores Online, Casual/Ranked/Privadas en curso, Cola Matchmaking, Finalizadas, Usuarios, Sancionados, Economía y Movimientos*) para inspeccionar su listado en vivo y moderar salas activas.
  - **Configuración de Tiempo de Turno y Vencimiento por Modo:** Permite ajustar en caliente para **Sala Privada**, **Partida Casual** y **Partida Ranked** tanto los segundos límite de cada turno (`05:00` por defecto) como qué ocurre al agotarse el reloj (*Pasar turno automáticamente* o *Conceder la victoria al rival*).
  - **ABM 360° de Usuarios con Buscador y Filtros:** Ver perfil completo, historial, cartas poseídas, rarezas, consumibles y decks creados; crear cuentas, editar nombre, contraseña, rol (`user` / `admin`), MMR, monedas, puntos de desarme, sobres gratis, agregar/quitar cartas y rarezas, otorgar/revocar títulos y medallas, **bloquear/desbloquear**, **banear/desbanear** (temporal o permanente con motivo) y **eliminar cuentas**.

---

## 🔒 Seguridad y Rendimiento (OWASP Top 10)

- **Autenticación robusta y ocultamiento de credenciales:** Hashing nativo con `PASSWORD_ARGON2ID`, protección `#[\SensitiveParameter]` en parámetros sensibles para impedir fugas en trazas de error, `#[\NoDiscard]` (PHP 8.5) en verificaciones críticas de seguridad y comparación en tiempo constante contra ataques de enumeración.
- **Criptografía y Base de Datos optimizadas para PHP 8.5.13:** Barajado de mazos, dados y generación de códigos en C mediante `Random\Randomizer` (`Random\Engine\Secure`), y conexión dedicada `Pdo\Mysql` con sincronización horaria directa en el handshake (`Mysql::ATTR_INIT_COMMAND`) sin viajes extra a la BD.
- **Protección de sesión y CSRF:** Cookies de sesión con `HttpOnly`, `SameSite=Lax`, `use_strict_mode=1`, regeneración de ID al autenticar, validación estricta de token CSRF (`hash_equals`) en toda mutación `POST` y `session_write_close()` temprano para no bloquear peticiones concurrentes de sincronización.
- **Prevención de Inyección SQL y XSS:** 100% de consultas mediante `PDO` con sentencias preparadas reales (`ATTR_EMULATE_PREPARES => false`) y escape sistemático de salida en el DOM.
- **Endurecimiento HTTP y Protección de Directorios:** Cabeceras `Content-Security-Policy (CSP)`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, bloqueo directo por `.htaccess` sobre `config/`, `src/`, `sql/`, `bin/`, `all_cards.json` y archivos sensibles, más tabla `rate_limits` contra fuerza bruta en login, registro y chat.
- **Sincronización Delta Ultrarrápida:** El endpoint `api/match.php?action=sync` verifica primero en una lectura ligera de clave primaria si cambió `state_version`, respondiendo en `< 1 ms` cuando no hay mutaciones en el tablero.

---

## 📁 Estructura del Proyecto

```text
digitcg/
├── api/                    # Endpoints JSON RESTful (auth, cards, decks, lobby, match, profile, shop, rewards, admin)
├── assets/
│   ├── cards/              # Dorsos oficiales (.webp), cartas locales opcionales y carpeta tokens/ (01..19)
│   ├── css/                # Estilos modulares (main.css, board.css, rarity.css con 6 shaders distintos)
│   ├── js/                 # Módulos ES6 (app, api, lobby, sandbox, shop, rewards, admin, deckbuilder, encyclopedia, profile, help, rules, cards-ui)
│   └── rules/              # Documentos oficiales en PDF (manual.pdf, general_rule.pdf, tournament_rules.pdf)
├── bin/                    # Scripts CLI (sync_cards.php, migrate.php, make_admin.php)
├── config/
│   └── config.php          # Configuración de Base de Datos, seguridad y parámetros de juego
├── sql/
│   └── schema.sql          # Esquema completo MySQL/MariaDB (usuarios, colección, tienda, misiones, logros, partidas)
├── src/
│   ├── bootstrap.php       # Autoloader PSR-4 ligero e inicialización (PHP 8.5+)
│   ├── Core/               # Database (Pdo\Mysql + UTF-8), Security (Sesiones, CSRF, Admin Guard, Rate-Limit), Response
│   └── Services/           # SandboxEngine, MatchmakingService, ShopService, ProgressionService, AdminService, DeckService, CardService, AuthService
├── all_cards.json          # Índice maestro de códigos de cartas para sincronización del catálogo
├── .htaccess               # Reglas de seguridad Apache, bloqueo de carpetas internas y cabeceras HTTP
└── index.php               # Punto de entrada único (SPA) con inyección segura de CSRF y CSP
```

---

## ⚙️ Requisitos del Servidor

- **PHP:** **`8.5.13`** (requiere rama **PHP `8.5+`**; verificado automáticamente en `src/bootstrap.php`).
  - Extensiones requeridas: `pdo_mysql` (con clase nativa `Pdo\Mysql`), `mbstring`, `random`, `json`, `curl` (para sincronización CLI).
- **Base de Datos:** **MySQL `8.0+`** o **MariaDB `10.4+`** con soporte `InnoDB` y `utf8mb4`.
- **Servidor Web:** **Apache `2.4+`** con `mod_rewrite` y `mod_headers` activos (estándar en cPanel/Plesk/XAMPP) o **Nginx** con `PHP 8.5-FPM`.
- **Certificado SSL (HTTPS):** Recomendado en producción (Let's Encrypt gratuito en cualquier panel de hosting); el sistema detecta HTTPS automáticamente y activa el atributo `Secure` en la cookie de sesión.

---

## 🚀 Instalación Desde Cero en un Hosting Propio

A continuación se detallan los pasos completos tanto para **Hosting Compartido (cPanel / Plesk / Hostinger / DirectAdmin)** como para un **Servidor VPS Linux (Ubuntu / Debian)**.

---

### Opción A: Instalación en Hosting Compartido (cPanel / Plesk / DirectAdmin)

#### Paso 0: Seleccionar PHP 8.5 en tu Panel de Hosting
1. En **cPanel**, abre **MultiPHP Manager** o **Select PHP Version** (en Plesk: *Configuración de PHP*).
2. Selecciona **PHP 8.5** (idealmente `8.5.13`) para el dominio o subdominio donde alojarás DigiTCG Online y verifica que estén marcadas las extensiones `pdo_mysql`, `mbstring` y `curl`.

#### Paso 1: Crear la Base de Datos MySQL
1. Ingresa al panel de tu hosting (**cPanel → Bases de datos MySQL** o equivalente).
2. Crea una nueva base de datos (por ejemplo: `usuario_digitcg`).
3. Crea un usuario de base de datos con una contraseña segura y asígnale **TODOS LOS PRIVILEGIOS (`ALL PRIVILEGES`)** sobre esa base de datos.

#### Paso 2: Subir los Archivos al Servidor
1. Sube todo el contenido del repositorio a la carpeta pública de tu dominio (por ejemplo `public_html/` si va en la raíz `https://tudominio.com`, o `public_html/digitcg/` si va en subcarpeta).
2. **Importante:** Asegúrate de incluir los archivos ocultos `.htaccess` tanto de la raíz como de las subcarpetas `config/`, `src/`, `sql/` y `bin/`.

#### Paso 3: Configurar `config/config.php`
Edita el archivo `config/config.php` con los datos reales de tu base de datos MySQL:

```php
'db' => [
    'host' => '127.0.0.1', // O 'localhost' según indique tu proveedor de hosting
    'port' => 3306,
    'dbname' => 'usuario_digitcg',
    'user' => 'usuario_db',
    'pass' => 'TU_CONTRASENA_SEGURA_AQUI',
    'charset' => 'utf8mb4',
],
```

> **Consejo de Seguridad para GitHub:** Antes de subir tu código a un repositorio público, mantén contraseñas vacías o de ejemplo en `config/config.php` (o añade `config/config.php` a `.gitignore` tras subir una plantilla `config/config.example.php`) para no publicar credenciales reales.

#### Paso 4: Importar el Esquema y el Catálogo de Cartas
Tienes **dos formas** de poblar la base de datos:

- **Forma 1 — Si tu hosting tiene acceso SSH / Terminal (Recomendado):**
  1. Abre **phpMyAdmin**, selecciona tu base de datos e importa `sql/schema.sql` (esto crea todas las tablas y los títulos desbloqueables).
  2. Entra por SSH a la carpeta del proyecto y ejecuta el sincronizador oficial de cartas y tokens:
     ```bash
     php bin/sync_cards.php
     php bin/migrate.php
     ```
     *(Descargará y normalizará automáticamente las +5.200 cartas respetando los límites de tasa de la API pública de `digimoncard.io`, además de registrar los 19 Tokens oficiales).*

- **Forma 2 — Si tu hosting compartido NO tiene SSH (Solo phpMyAdmin):**
  1. Instala primero el proyecto en tu PC local con **XAMPP** y ejecuta una sola vez `php bin/sync_cards.php` y `php bin/migrate.php`.
  2. Desde el `phpMyAdmin` de tu PC local, exporta la base de datos `digitcg` en un archivo `.sql.gz` (comprimido con gzip, ocupa apenas ~1.5 MB con todas las cartas ya listas).
  3. En el `phpMyAdmin` de tu hosting web, importa ese archivo `.sql.gz`. ¡Tendrás las tablas, los sets, las +5.200 cartas y los 19 Tokens listos al instante sin usar SSH!

#### Paso 5: Cuenta Administrador y Puesta en Marcha
1. Al ejecutar `php bin/migrate.php`, si no existe ningún administrador se crea automáticamente la cuenta inicial **`admin`** con contraseña **`AdminDigi2026!`** (cámbiala inmediatamente desde el menú **🛡️ Admin** tras tu primer inicio de sesión en producción).
2. También puedes crear o promover cualquier cuenta a Administrador por CLI en cualquier momento:
   ```bash
   php bin/make_admin.php mi_usuario MiClaveSegura2026!
   ```
3. Abre `https://tudominio.com` en tu navegador. Cada nuevo jugador que se registre recibirá automáticamente su **Mazo de Inicio** y sus cartas iniciales para comenzar a competir y progresar en la Tienda.

---

### Opción B: Instalación en Servidor VPS Linux (Ubuntu / Debian + Apache + PHP 8.5.13)

#### 1. Instalar Apache, MariaDB/MySQL y PHP 8.5 (PPA `ondrej/php`)
```bash
sudo apt update
sudo apt install -y software-properties-common ca-certificates lsb-release apt-transport-https curl git unzip
sudo add-apt-repository ppa:ondrej/php -y
sudo apt update
sudo apt install -y apache2 mariadb-server php8.5 libapache2-mod-php8.5 php8.5-cli php8.5-mysql php8.5-mbstring php8.5-curl php8.5-xml
sudo a2enmod rewrite headers php8.5
php -v # Verificar que muestre PHP 8.5.13 (o 8.5.x)
```

#### 2. Crear la Base de Datos y el Usuario en MySQL
```bash
sudo mysql -u root
```
Dentro de la consola SQL ejecuta:
```sql
CREATE DATABASE digitcg CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'digitcg_user'@'127.0.0.1' IDENTIFIED BY 'CambiaEstaClaveSegura_2026!';
GRANT ALL PRIVILEGES ON digitcg.* TO 'digitcg_user'@'127.0.0.1';
FLUSH PRIVILEGES;
EXIT;
```

#### 3. Clonar el Repositorio e Importar el Esquema
```bash
cd /var/www/html
sudo git clone https://github.com/TU_USUARIO/digitcg.git
cd digitcg
sudo mysql -u digitcg_user -p digitcg < sql/schema.sql
```

#### 4. Configurar Credenciales y Permisos
Edita `/var/www/html/digitcg/config/config.php` con `digitcg_user` y tu contraseña, y ajusta permisos de solo lectura seguros para el servidor web:
```bash
sudo chown -R www-data:www-data /var/www/html/digitcg
sudo find /var/www/html/digitcg -type d -exec chmod 755 {} \;
sudo find /var/www/html/digitcg -type f -exec chmod 644 {} \;
```

#### 5. Sincronizar el Catálogo Completo de Cartas y Tokens
```bash
php bin/sync_cards.php
php bin/migrate.php
```

#### 6. Configurar VirtualHost de Apache (`AllowOverride All`) y SSL
Asegúrate de que tu bloque `<Directory /var/www/html/digitcg>` en `/etc/apache2/sites-available/000-default.conf` (o el archivo de tu dominio) permita procesar los archivos `.htaccess` de seguridad:
```apache
<Directory /var/www/html/digitcg>
    Options -Indexes +FollowSymLinks
    AllowOverride All
    Require all granted
</Directory>
```
Reinicia Apache e instala HTTPS gratuito con Certbot si tienes dominio:
```bash
sudo systemctl restart apache2
# Opcional con dominio propio:
# sudo apt install -y certbot python3-certbot-apache && sudo certbot --apache -d tudominio.com
```

> **Nota si utilizas Nginx en lugar de Apache:** Como Nginx no lee archivos `.htaccess`, bloquea el acceso público a las rutas internas añadiendo en tu bloque `server {}`:
> ```nginx
> location ~ ^/(config|src|sql|bin)/ { deny all; return 403; }
> location ~* (\.sql|\.log|\.md|\.ini|all_cards\.json)$ { deny all; return 403; }
> ```

---

### Opción C: Instalación Rápida en Local (XAMPP con PHP 8.5.13 en Windows)

1. Copia el proyecto en `C:\xampp\htdocs\digitcg`.
2. Inicia **Apache** y **MySQL** desde el Panel de Control de XAMPP.
3. Importa `sql/schema.sql`:
   ```powershell
   C:\xampp\mysql\bin\mysql.exe -u root < C:\xampp\htdocs\digitcg\sql\schema.sql
   ```
4. Sincroniza el catálogo de cartas y los 19 Tokens oficiales:
   ```powershell
   C:\xampp\php\php.exe C:\xampp\htdocs\digitcg\bin\sync_cards.php
   C:\xampp\php\php.exe C:\xampp\htdocs\digitcg\bin\migrate.php
   ```
5. Abre `http://localhost/digitcg/` en el navegador.

---

## 🛠️ Mantenimiento y Ampliaciones

- **Actualizar expansiones futuras de cartas:** Reemplaza `all_cards.json` cuando salgan nuevas colecciones (`BT`, `EX`, `ST`, `P`) y ejecuta `php bin/sync_cards.php`. El script es incremental: solo consulta las cartas nuevas que aún no figuren sincronizadas en tu base de datos y actualiza el conteo de expansiones.
- **Añadir nuevos Tokens en el futuro:** Basta con colocar cualquier nueva imagen numerada en `assets/cards/tokens/` con el formato `20-Nombre_Del_Token.png` y ejecutar `php bin/migrate.php` (el sistema la detecta automáticamente y la habilita tanto en la Enciclopedia como en el invocador de partida).
- **Imágenes de cartas en caché local (Opcional):** Por defecto las cartas regulares cargan de forma óptima desde el CDN de `images.digimoncard.io` (con carta de respaldo automática si aún no existe ilustración). Si deseas alojar imágenes `.webp` localmente, colócalas en `assets/cards/{CODIGO}.webp` (ej. `assets/cards/BT1-010.webp`) y vuelve a ejecutar `sync_cards.php`.
- **Actualizar PDFs de reglas:** Sustituye `manual.pdf`, `general_rule.pdf` o `tournament_rules.pdf` dentro de `assets/rules/` manteniendo el mismo nombre de archivo para actualizar al instante el visor integrado de toda la plataforma.

---

## ⚖️ Aviso Legal (Fan Project)

*Digimon* y *Digimon Card Game* son marcas registradas e propiedad intelectual de **Bandai Co., Ltd.**, **Akiyoshi Hongo** y **Toei Animation**. Este software es un simulador comunitario sin fines de lucro creado con propósitos educativos y de entretenimiento entre aficionados.
