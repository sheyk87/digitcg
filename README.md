# ◆ DigiTCG Online — Simulador Web Multijugador (Full Sandbox Autoritativo)

![PHP](https://img.shields.io/badge/PHP-8.5.13-777BB4?logo=php&logoColor=white)
![MySQL](https://img.shields.io/badge/MySQL%20%2F%20MariaDB-8.0%2B%20%7C%2010.4%2B-4479A1?logo=mysql&logoColor=white)
![JavaScript](https://img.shields.io/badge/Vanilla%20JS-ES6%20Modules-F7DF1E?logo=javascript&logoColor=black)
![Security](https://img.shields.io/badge/Seguridad-OWASP%20Top%2010-10B981)
![Dependencies](https://img.shields.io/badge/Dependencias%20Externas-0-00D4FF)

**DigiTCG Online** es una plataforma web multijugador completa para jugar **Digimon Card Game** 100% en el navegador. Combina un motor **Full Sandbox Autoritativo** con estricta **Niebla de Guerra (Fog-of-War)**, emparejamiento competitivo **Ranked (MMR/Elo)**, colas **Casuales**, **Salas Privadas por código**, constructor de mazos reglamentario, enciclopedia completa (+5.200 cartas y Tokens oficiales) y visor integrado de reglamentos en PDF.

Está diseñado y optimizado nativamente para **PHP 8.5.13** con **cero dependencias externas** (`Pdo\Mysql` nativo, `Random\Randomizer` criptográfico en C, atributos `#[\NoDiscard]` y `#[\SensitiveParameter]`, operador pipe `|>`, Vanilla JS ES6 y CSS3 con aceleración GPU), por lo que puede alojarse fácilmente tanto en **hosting compartido con selector MultiPHP 8.5 (cPanel / Plesk / Hostinger / DirectAdmin)** como en un **VPS propio**, sin requerir demonios de Node.js ni servidores WebSocket externos.

---

## ✨ Características Principales

### ⚔️ 1. Tablero Interactivo Full Sandbox Autoritativo
- **Estado 100% autoritativo en servidor y Niebla de Guerra real:** Ningún cliente puede manipular resultados ni espiar cartas ocultas. El servidor proyecta únicamente las cartas visibles para cada jugador (el orden del mazo, Digi-Eggs y cartas boca abajo de Seguridad o Mano rival nunca viajan al navegador contrario).
- **Preparación y Mulligan reglamentario:** Sorteo criptográfico (`CSPRNG`) del Turno 1, robo inicial de 5 cartas, decisión individual de **Conservar Mano** o realizar **1 Mulligan**, y despliegue automático de las 5 cartas de Seguridad.
- **Medidor de Memoria Oficial (`10 ← 0 → 10`) y Fases:** Barra central interactiva para ajustar la memoria exacta en un clic, control de fases (*1. Activar, 2. Robar, 3. Crianza, 4. Principal*) y menú de **Pasar Turno** (manteniendo la memoria actual o dejando al rival en 3).
- **Gestión completa de Pilas y Digievolución:**
  - *Hatch* de Digi-Eggs y promoción desde el **Breeding Area** al **Battle Area**.
  - Separación automática en campo entre la fila principal de **Digimon** y la fila de soporte para **Tamers / Options con `<Delay>`**.
  - **Digievolución** sobre cualquier unidad compatible (con opción de robar +1 carta automáticamente o evolucionar sin robo), inserción de cartas como fuentes superiores o inferiores, **`<De-Digivolve 1>`**, inspección/extracción de fuentes individuales, devolución a mano/mazo/seguridad (enviando fuentes al Trash según reglamento) y eliminación completa de pila.
  - Modificadores manuales en vivo por unidad: **`±DP`**, **`±Security Attack`** y etiquetas visibles en mesa (*`＜Blocker＞`, `＜Reboot＞`, `Stun`, `No ataca`*, etc.).
- **Combate visual, Revelaciones y Utilidades de Mesa:**
  - Flechas dinámicas en SVG al declarar ataques contra el jugador rival o sus Digimon, e intercepción visual al declarar **`<Blocker>`**.
  - **Zona de Revelación compartida** para resolver búsquedas (*Memory Boost, Training*, chequeos de Seguridad) a la vista de ambos jugadores, además de inspección privada del mazo o seguridad (registrada en el historial de batalla para transparencia).
  - Lanzamiento de dado (`1d6`), moneda, chat en tiempo real con mensajes rápidos, vista previa amplia lateral para leer cartas con mucho texto, **dorsos oficiales** para Main Deck y Digi-Eggs, efectos visuales holográficos por rareza (`C, U, R, SR, SEC, P/SP`) y avisos sonoros mediante *Web Audio API*.
- **Reloj estricto de 02:00 minutos por turno:** Sincronizado con el servidor para evitar bloqueos por inactividad.

### 🪙 2. Los 19 Tokens Oficiales Integrados
- Incluye las **19 fichas oficiales de Token** (`TOKEN-01` al `TOKEN-19`: *Token Genérico, Diaboromon, Amon of Crimson Flame, Umon of Blue Thunder, Gyuukimon, Fujitsumon, KoHagurumon, Familiar, Volée & Zerdrücken, Pipe Fox, WarGrowlmon, Taomon, Rapidmon, Uka no Mitama, Atho René & Por, Petrification, Hinukamuy, Kotenken y Paishu*).
- **En la Biblioteca (Enciclopedia):** Pueden buscarse por nombre, número, color, efecto o con el filtro rápido de Tokens (quedando excluidos automáticamente del armado de mazos para cumplir las reglas oficiales).
- **En Partida (`✨ Tokens`):** Buscador visual instantáneo para invocar de 1 a 5 copias en **tu propio Battle Area** o en el **Battle Area del rival** (ideal para efectos como *Fujitsumon* o *Petrification*), entrando activos o suspendidos. Al salir del campo se eliminan automáticamente del juego y no permiten digievolucionar encima.

### 🌐 3. Modos de Juego y Actividad en Vivo en Pantalla Principal
- **3 Modos Online:**
  - **⚔️ Partida Casual:** Emparejamiento abierto sin arriesgar MMR; suma para estadísticas generales y permite rehabilitar el historial de conducta.
  - **🏆 Partida Ranked:** Emparejamiento competitivo progresivo por cercanía de MMR (`±150` inicial, ampliándose cada 10s).
  - **🔑 Sala Privada por Código:** Creación e ingreso mediante código único de 6 caracteres para jugar con amigos o torneos (no altera el MMR ni los porcentajes competitivos).
- **Panel de Actividad en Vivo en el Lobby:**
  - Indicadores en tiempo real de **Jugadores Online**, **Partidas Casuales en Curso** y **Partidas Ranked en Curso**.
  - Lista en vivo de partidas activas (mostrando jugadores, turno, tiempo transcurrido y, en Ranked, el **MMR coloreado según su división**).
  - Historial público de las **últimas 10 partidas finalizadas** (Casual y Ranked) con estado de cada jugador (*Victoria, Derrota, Abandono, Empate o Sin Penalización*), duración y variación de `±MMR` con el color oficial de su división.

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

### 🗂️ 6. Editor de Decks, Enciclopedia, Perfiles y Reglas PDF
- **Constructor de Mazos:** Validación oficial estricta (`50 cartas Main` + `0 a 5 Digi-Eggs`, máximo `4 copias` por código o hasta `50 copias` en cartas con regla especial como *Mother D-Reaper, ADR-02 Searcher, Eosmon BT6-085, Vemmon BT11-065*), generador de 4 Mazos Starter legales en 1 clic, importación/exportación de listas, curva de niveles y **Simulador de Mano Inicial + 5 Seguridades**.
- **Reglas Oficiales en PDF en todo momento:** Visor integrado (y apertura en pestaña nueva / descarga) accesible desde la pantalla de login, barra superior, Lobby, Ayuda y **dentro de la partida** para consultar el *Manual Oficial*, *Reglas Generales (Comprehensive Rules)* y *Reglas de Torneo*.
- **Academia y Ayuda TCG:** Guía interactiva integrada con reglas básicas, fases, combate, buscador de *Keywords*, explicación detallada del cálculo de MMR y normativa Ranked.
- **Perfiles y Clasificación (Leaderboard):** Biografía, carta avatar, títulos desbloqueables, barras de rendimiento (% G/E/P en Global, Ranked y Casual) e historial clicable para inspeccionar el perfil de cualquier rival.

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
├── api/                    # Endpoints JSON RESTful (auth, cards, decks, lobby, match, profile)
├── assets/
│   ├── cards/              # Dorsos oficiales (.webp), cartas locales opcionales y carpeta tokens/ (01..19)
│   ├── css/                # Estilos modulares (main.css, board.css, rarity.css)
│   ├── js/                 # Módulos ES6 del cliente (app, api, lobby, sandbox, deckbuilder, encyclopedia, profile, help, rules, cards-ui)
│   └── rules/              # Documentos oficiales en PDF (manual.pdf, general_rule.pdf, tournament_rules.pdf)
├── bin/                    # Scripts CLI de administración (sync_cards.php, migrate.php)
├── config/
│   └── config.php          # Configuración de Base de Datos, seguridad y parámetros de juego
├── sql/
│   └── schema.sql          # Esquema completo de Base de Datos MySQL / MariaDB y semilla de títulos
├── src/
│   ├── bootstrap.php       # Autoloader PSR-4 ligero e inicialización
│   ├── Core/               # Database (PDO), Security (Sesiones, CSRF, Rate-Limit), Response
│   └── Services/           # SandboxEngine, MatchmakingService, DeckService, CardService, AuthService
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

#### Paso 5: ¡Listo para Jugar!
1. Abre `https://tudominio.com` en tu navegador.
2. Registra tu cuenta de Tamer: el sistema te entregará automáticamente un **Mazo Starter legal de 50 cartas** para que puedas entrar a jugar de inmediato.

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
