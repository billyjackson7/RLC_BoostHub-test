// Small helpers for texts and files, for every part of the editor.
#pragma once

#include <algorithm>
#include <cctype>
#include <cmath>
#include <cstdio>
#include <string>

#include <windows.h>

namespace montage {

inline std::wstring wideOf(const std::string& s) {
	const int n = MultiByteToWideChar(CP_UTF8, 0, s.data(), int(s.size()), nullptr, 0);
	std::wstring w(n, 0);
	MultiByteToWideChar(CP_UTF8, 0, s.data(), int(s.size()), &w[0], n);
	return w;
}
inline std::string utf8Of(const std::wstring& w) {
	const int n = WideCharToMultiByte(CP_UTF8, 0, w.data(), int(w.size()), nullptr, 0, nullptr, nullptr);
	std::string s(n, 0);
	WideCharToMultiByte(CP_UTF8, 0, w.data(), int(w.size()), &s[0], n, nullptr, nullptr);
	return s;
}
/** two spellings of one file are the same */
inline std::string plainPath(std::string s) {
	for (char& c : s) c = c == '\\' ? '/' : char(std::tolower(static_cast<unsigned char>(c)));
	return s;
}
inline std::string leafOf(const std::string& f) { return f.substr(f.find_last_of("\\/") + 1); }
inline std::string stemOf(const std::string& f) {
	const std::string l = leafOf(f);
	return l.substr(0, l.find_last_of('.'));
}
/** 1:05.90 */
inline std::string clockOf(float t, bool fine = true) {
	char b[24];
	t = std::max(0.f, t);
	if (fine) std::snprintf(b, sizeof b, "%d:%05.2f", int(t) / 60, std::fmod(t, 60.f));
	else std::snprintf(b, sizeof b, "%d:%02d", int(t) / 60, int(t) % 60);
	return b;
}

}  // namespace montage
