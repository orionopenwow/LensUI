---
id: phone-and-gestures
title: Phone & gestures
summary: Use your phone as a trackpad, keyboard and remote, wave at the camera, and play the Arcade.
minutes: 4
order: 13
requires: config.mobile exists
requiresNote: Lens Mobile isn't in this build yet. This lesson unlocks when it lands.
---

## Turn on Lens Mobile
show: settings:mobile:Lens Mobile
check: config.mobile.enabled == true

Lens Mobile is off until you turn it on. It only answers phones on your home Wi-Fi, and nothing goes through the internet.

## Pair your phone
show: settings:mobile:Pair a phone
check: event:phone-paired

Press Pair a phone and point your phone's camera at the QR code. The page opens in your phone's browser with no app to install. Add it to your home screen so it opens full screen next time. The code works once and expires after five minutes.

## Try the trackpad
Drag one finger to move the pointer. Tap to click, tap with two fingers to right-click, and drag two fingers to scroll. Swipe three fingers left or right to change desktop, or up for the Overview. The Keys tab types into whatever is focused, and Media is a remote for music and slides.

## Wave at your camera (optional)
show: settings:mobile:Camera gestures
check: config.gestures.enabled == true

Camera gestures are off until you turn them on. By default the camera is only on while music or a video plays, and the camera light shows whenever Lens is watching. Video stays on this PC and is never saved. Hold an open palm still to wake it, then swipe to change desktop, swipe up for the Overview, or pinch to play and pause. Practice shows what Lens sees before you rely on it.

## Play a game
show: settings:mobile:Lens Arcade
check: event:arcade-played

Open the Arcade and pick Star Catcher, Paddle Duel or Lens Says. Phones join from their Play tab, your hand works when camera gestures are on, and the arrow keys always work.
