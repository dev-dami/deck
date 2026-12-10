# Local Wi-Fi testing (Android)

Use the **LAN** APK built from `apps/mobile` (`5.0.0`, Android version code 4,
built with `EXPO_PUBLIC_DECK_LAN_HTTP=1`) and the `deck` `v5.0.0` engine binary.
Install the new APK over any earlier build; the package and signing key are
unchanged. Expo Go and USB debugging are not required.

This is a trusted-network test configuration. Noise encrypts messages, but
HTTP exposes relay authentication tokens and metadata. Do not expose this
development server to the internet or forward its port through your router.
Wrangler also exposes local development tooling. Native passkeys require a
verified domain and are not enabled by this LAN setup.

## 1. Connect from the desktop app or headless CLI

In the Deck desktop app (`desktop-shell`), open **Link Phone** (or Settings →
Phone) to start the local Wi-Fi relay and daemon, share the current project,
and show the pairing QR.

From the headless CLI in your project directory, run the one-step connect
command:

```powershell
deck mobile connect --lan --project .
```

For browser-based LAN access without the relay/native app, you can also run
`deck remote --lan` (or `deck serve --remote --lan`) and pair with
`deck remote pair`.

`deck mobile connect --lan` replaces the manual setup/relay/daemon/pair
sequence below. It still needs Node.js and this checkout's installed Worker
runtime. The first run locates the runtime from the project/executable
ancestors; if needed, pass `--relay-dir C:\path\to\deck\pkg\remote\relay`.
The location is remembered for later use from other projects. Windows Firewall
or Wi-Fi client isolation may still require the network checks below.

To build and install the `deck` binary from source on Windows (close running
Deck processes first):

```powershell
cd C:\path\to\deck
go build -o deck.exe .
$deckBin = "$env:LOCALAPPDATA\deck\bin"
Copy-Item ".\deck.exe" "$deckBin\deck.exe" -Force
deck --version
deck mobile setup --help
```

`deck mobile setup --help` must include `--allow-lan-http`.

## 2. Start the local relay

Connect both devices to the same trusted Wi-Fi. Use `ipconfig` to find the
PC's **Wi-Fi IPv4 address**, not a virtual adapter or loopback address. The
address observed on a sample LAN machine is `192.168.1.10`;
replace it below with your machine's IPv4 address.

In a PowerShell window that you keep open:

```powershell
cd C:\path\to\deck\pkg\remote\relay
node node_modules/wrangler/bin/wrangler.js dev --local --ip 192.168.1.10 --port 8787
```

The existing installed Wrangler is used. A fresh checkout needs its relay
dependencies installed first. This runs local Durable Objects; no Cloudflare
login or deployment is required. See the official
[Wrangler dev options](https://developers.cloudflare.com/workers/wrangler/commands/workers/).

If Windows blocks access, ensure this trusted Wi-Fi has the Private network
profile. In an elevated PowerShell window, an example narrow firewall rule is:

```powershell
New-NetFirewallRule -DisplayName 'Deck LAN relay 8787' -Direction Inbound -Action Allow -Protocol TCP -LocalPort 8787 -LocalAddress 192.168.1.10 -RemoteAddress LocalSubnet -Profile Private
```

Open `http://192.168.1.10:8787` in the phone's browser to check reachability.
Use the native app for pairing. If the page cannot be reached, check the IP,
firewall and guest-network/client-isolation settings before trying a QR.

## 3. Configure Deck and pair

In another PowerShell window:

```powershell
deck mobile setup --allow-lan-http --relay http://192.168.1.10:8787 --name 'My PC'
deck mobile projects add C:\path\to\deck --name 'Deck'
deck mobile daemon
```

Keep that daemon window open. If an earlier daemon is already running, stop
it in its original terminal before starting this one, since configuration is
read at startup. In a third window:

```powershell
deck mobile status
deck mobile pair
```

Status should say the relay is online. Open the Android app, scan the QR,
check the displayed PC/relay, and confirm. Keep `pair` running until it reports
success. The QR expires after five minutes and can be used once. Open Deck on
the shared project to test live sessions. `deck mobile devices` lists phones.

## Stop testing

Stop the foreground daemon and relay with Ctrl+C in their windows. If you
added the example firewall rule, remove it from elevated PowerShell:

```powershell
Remove-NetFirewallRule -DisplayName 'Deck LAN relay 8787'
```

Switching back to an HTTPS relay can disable the desktop LAN opt-in explicitly:
`deck mobile setup --allow-lan-http=false --relay https://YOUR_REAL_RELAY`.
New relay addresses may require re-pairing. A changed PC DHCP address requires
updating the relay bind address/configuration and possibly the firewall rule.

## Verification boundary

The real local Worker, Go daemon and shared TS phone protocol were tested
together using isolated state: new-host registration, IKpsk2 pairing,
authenticated IK session and `inbox.get` passed. Android manifest generation
was checked with LAN enabled and disabled. Physical Android Wi-Fi access,
native crypto, camera scanning and UI acceptance still require device tests.
