# Multiplayer & Live Sessions Guide

PixoSpritz includes built-in cloud multiplayer synchronization so your `.pxz` Cartridges can host live social hubs, cooperative quests, Live Premieres, and real-time minigames — with zero server setup required.

## 1. Enable Multiplayer in Project Settings

Open **World → Project Settings → Multiplayer** in PixoSpritz Studio (or add a `network` block to `manifest.json`):

```json
{
  "title": "Lantern Plaza Online",
  "version": "1.0.0",
  "initialZones": ["plaza_hub"],
  "network": {
    "enabled": true,
    "authority": "server",
    "maxPlayers": 16,
    "tickRate": 20
  }
}
```

When `network.enabled` is `true`, PixoSpritz Console automatically connects players to a live cloud room for each zone when they launch your Cartridge from your PixoSpritz account or the Pixoverse Gallery. If a player is offline, the world degrades gracefully to local single-player mode so they can still explore.

## 2. Cloud Zone Rooms & Built-In Safety

Every zone in a published multiplayer Cartridge gets its own managed cloud room:

- **Automatic Room Provisioning**: Players entering the same zone are placed together with live presence, avatar sync, and automatic host failover if the room host leaves.
- **Authoritative Movement Validation**: Built-in rate limiting and movement checks prevent speed-hacking while keeping movement responsive.
- **Live Director Sessions**: Supports live commentary, synchronized cutscene cues, and audience voting during Live Premieres.

## 3. Smooth Netcode Feel

PixoSpritz's built-in multiplayer runtime handles the hard parts automatically:

- **Snapshot Interpolation**: Remote avatars smoothly interpolate positions rather than snapping between network updates.
- **Client Prediction & Reconciliation**: Local movement stays instant and reconciles smoothly with server updates without jarring rubber-banding.
- **Automatic Reconnect**: Brief connection drops reconnect seamlessly without kicking players out of the zone.

## 4. Zone Chat, Greetings & Floating Speech Bubbles

Players and scripts can communicate in-scene without opening a modal dialogue box:

- **Zone Chat Drawer**: Press the bound `chat` key (or call `pixos.open_chat()`) to open the Zone Chat drawer. Submitting a message logs it to room history, floats a speech bubble above the player's avatar, emits `chat:message` for script listeners, and broadcasts to every player in the zone.
- **Floating Speech Bubbles**: Call `pixos.say('avatar', 'LFG!', { style = 'emote', broadcast = true })` or `pixos.set_greeting('avatar', 'Trading potions!')` to float a styled bubble above any sprite or 3D object.
- **Interactive Riddles & Passwords**: Call `pixos.prompt_input('Speak the password:', { password = true })` for gated doors, NPC riddles, or custom naming — gameplay input locks automatically while typing.

## 5. Reference Cartridge: Lantern Plaza Online

Open **Lantern Plaza Online** from the **Pixoverse Gallery** and click **Remix in Studio** (or play it in two browser tabs side by side in **PixoSpritz Console**) to explore a complete working reference for live avatar movement, zone chat, floating speech bubbles, cooperative lantern beacons, and cross-zone portals between **Lantern Plaza** and **Duel Courtyard**.
