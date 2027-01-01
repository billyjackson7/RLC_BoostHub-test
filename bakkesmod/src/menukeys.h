// Who gets a key or a button while the hub's menu stands over Rocket League. No Windows and no game here: the self test
// runs it (test/selftest.cpp, testMenuKeys).
//
// Escape goes three ways, and the menu has to be first in all of them:
//  1. BakkesMod draws its windows one after the other, and right after our Render() it looks whether Escape is down: a window
//     that is an "active overlay" (ours has to be one, for the mouse) is closed then. The menu was gone for up to 0.7 s, the
//     arena behind it was seen, and every key went to Rocket League meanwhile (bakkesmod.log: "Closing window rlcareercore",
//     "Opened window rlcareercore"). So Escape is taken out of ImGui's keys once we have read it: Esc, overlay().
//  2. Rocket League's own keys (HandleKeyPress): take().
//  3. The menu itself: Esc::frame() says once per press that it went down.
#pragma once

#include <cstdint>
#include <cstring>

namespace rlcc {
namespace menukeys {

/** Escape while the menu is shown. ImGui's own word is not enough: we take the key away from it, and Windows repeats it */
struct Esc {
	static constexpr int64_t kLetGoMs = 50;  // a repeat that was still on its way is no second press
	bool held = false;
	int64_t at = 0;
	enum What { Nothing = 0, Down, Up, Tap };

	/** every picture. seen: ImGui had it down; down: the keyboard has it down; tapped: pressed since the last look (a press
	 *  shorter than a picture); front: the game is the window in front */
	What frame(bool seen, bool down, bool tapped, bool front, int64_t now) {
		if (!front) {
			const bool was = held;
			held = false;
			return was ? Up : Nothing;
		}
		if (seen || down || tapped) {
			at = now;
			if (held) return Nothing;
			held = seen || down;
			return held ? Down : Tap;
		}
		if (!held || now - at < kLetGoMs) return Nothing;
		held = false;
		return Up;
	}
	/** the menu comes to the front: what is down now was pressed for what stood there before */
	void settle(bool down, int64_t now) { held = down, at = now; }
};

/** What IsActiveOverlay() says. BakkesMod asks it in the moment it finds Escape down, to close the window: the menu says no
 *  then (and takes the key); the car editor is closed that way */
inline bool overlay(bool editor, bool menu, bool escapeDown) { return editor || (menu && !escapeDown); }

enum class Key { Pad, Escape, Function, Other };
inline Key kind(const char* name, bool pad) {
	if (pad) return Key::Pad;
	if (!std::strcmp(name, "Escape")) return Key::Escape;
	if (name[0] == 'F' && name[1] >= '1' && name[1] <= '9') return Key::Function;
	return Key::Other;
}
/** Is this key kept from Rocket League? type: 0 pressed, 1 let go, 2 held. Let go always arrives: it may have been pressed
 *  before the menu came. F2 and F6 open BakkesMod's own windows, they work even when ours could not be opened */
inline bool take(bool menu, Key k, int type) { return menu && type != 1 && k != Key::Function; }

/**
 * Text for the fields of the menu. Windows sends the characters after the keys, and BakkesMod hands them on. When keys come
 * and never a character (issue 224: nothing could be typed in the browser), the character is made from the key here. As
 * soon as a real one came, nothing is made any more: none is ever there twice.
 */
struct Typing {
	static constexpr int64_t kWaitMs = 60;
	static constexpr int kMax = 16;
	bool real = false;
	int n = 0;
	struct { int key; int64_t at; } wait[kMax] = {};

	/** keys that write something (letters, digits, space, the number pad, the signs), without Ctrl or Alt alone */
	static bool writes(int vk, bool ctrl, bool alt) {
		if (ctrl != alt) return false;  // both: AltGr
		return vk == 0x20 || (vk >= 0x30 && vk <= 0x39) || (vk >= 0x41 && vk <= 0x5A) || (vk >= 0x60 && vk <= 0x6F && vk != 0x6C) || (vk >= 0xBA && vk <= 0xC0) || (vk >= 0xDB && vk <= 0xDF) || vk == 0xE2;
	}
	void down(int vk, int64_t now) {
		if (!real && n < kMax) wait[n].key = vk, wait[n].at = now, n++;
	}
	void came() { real = true, n = 0; }
	/** the next key whose character has to be made, 0: none */
	int due(int64_t now) {
		if (real || !n || now - wait[0].at < kWaitMs) return 0;
		const int vk = wait[0].key;
		for (int i = 1; i < n; i++) wait[i - 1] = wait[i];
		n--;
		return vk;
	}
};

// ------------------------------------------------------------------ the controller

/** the button of the game as XInput has it (bits), the triggers and the left stick above them; 0: none of ours */
enum : uint32_t { kLT = 0x10000, kRT = 0x20000, kUp = 0x40000, kDown = 0x80000, kLeft = 0x100000, kRight = 0x200000 };
inline uint32_t button(const char* n) {
	static const struct { const char* name; uint32_t bit; } all[] = {
	    {"XboxTypeS_A", 0x1000}, {"XboxTypeS_B", 0x2000}, {"XboxTypeS_X", 0x4000}, {"XboxTypeS_Y", 0x8000},
	    {"XboxTypeS_LeftShoulder", 0x100}, {"XboxTypeS_RightShoulder", 0x200}, {"XboxTypeS_LeftTrigger", kLT}, {"XboxTypeS_RightTrigger", kRT},
	    {"XboxTypeS_Back", 0x20}, {"XboxTypeS_Start", 0x10}, {"XboxTypeS_LeftThumbStick", 0x40}, {"XboxTypeS_RightThumbStick", 0x80},
	    {"XboxTypeS_DPad_Up", 1}, {"XboxTypeS_DPad_Down", 2}, {"XboxTypeS_DPad_Left", 4}, {"XboxTypeS_DPad_Right", 8},
	    {"Gamepad_LeftStick_Up", kUp}, {"Gamepad_LeftStick_Down", kDown}, {"Gamepad_LeftStick_Left", kLeft}, {"Gamepad_LeftStick_Right", kRight}};
	for (const auto& b : all)
		if (!std::strcmp(b.name, n)) return b.bit;
	return 0;
}

/**
 * Who reads the controller for the menu. An Xbox one is read by us (pads.h); every other one by the hub's page. But an Xbox
 * controller that only lies there (or a receiver, or a program that plays one) is no reason to be deaf to the one in the
 * player's hands: when Rocket League hears a button and no Xbox controller shows one, it is another controller, and
 * the page reads it. What Rocket League hears goes along, for the controllers the page does not know either.
 */
struct Source {
	static constexpr int64_t kNearMs = 150;  // the two hear the same press so far apart at most
	enum Mode { Away = 0, Xbox = 1, Page = 2 };
	bool other = false;
	int64_t asked = 0, used = -1000000;

	/** Rocket League heard a button go down */
	void heard(int64_t now) {
		if (!asked) asked = now;
	}
	/** every picture. there: an Xbox controller is plugged in; button: one of its buttons is down */
	Mode mode(bool front, bool there, bool button, int64_t now) {
		if (!front) {
			asked = 0;
			return Away;
		}
		if (button) used = now, other = false;
		if (asked && used >= asked - kNearMs) asked = 0;
		if (asked && now - asked >= kNearMs) asked = 0, other = there;
		return there && !other ? Xbox : Page;
	}
};

}  // namespace menukeys
}  // namespace rlcc
