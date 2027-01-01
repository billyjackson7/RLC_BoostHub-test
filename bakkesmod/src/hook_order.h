// Two DLLs of ours (the menu and the montage editor) look at the same functions of the graphics card's context. Each
// keeps what stood there before it and hands on to that. If one that already stands further down puts itself on top
// again, the two hand on to each other for ever, and the game goes down. So: only who is not called any more goes in anew.
#pragma once

#include <windows.h>
#include <d3d11.h>

namespace rlcc {
namespace hook {

/** the runtime's own function, not somebody's hook */
inline bool runtimes(const void* f) {
	HMODULE is = nullptr;
	return f && GetModuleHandleExW(GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS | GET_MODULE_HANDLE_EX_FLAG_UNCHANGED_REFCOUNT, reinterpret_cast<LPCWSTR>(f), &is) && is == GetModuleHandleW(L"d3d11.dll");
}

/** does our function have to be put in (again)? top: what stands in the table; ran: was ours called since the last look.
 *  own: the runtime's function stands there, so nobody hands on to ours any more, even if it was called a moment ago
 *  (Windows can write its own functions back in the middle of a picture) */
inline bool needed(const void* top, const void* ours, bool known, bool ran, bool own) { return top != ours && (own || !(known && ran)); }
inline bool needed(const void* top, const void* ours, bool known, bool ran) { return needed(top, ours, known, ran, runtimes(top)); }

/** ours stands under somebody else's hook, who still hands on to it: this file has to stay in the game's memory */
inline void pin(const void* ours) {
	HMODULE me = nullptr;
	GetModuleHandleExW(GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS | GET_MODULE_HANDLE_EX_FLAG_PIN, reinterpret_cast<LPCWSTR>(ours), &me);
}

/**
 * For as long as this lives, what goes through the context is ours and not the game's drawing: who looks at it there (both
 * DLLs do) neither counts it nor takes it for the end of something. The mark hangs on the context itself, the one thing
 * both DLLs have in common. On the thread that draws
 */
struct Aside {
	explicit Aside(ID3D11DeviceContext* context) : c(context) {
		UINT size = sizeof was;
		if (FAILED(c->GetPrivateData(mark(), &size, &was)) || size != sizeof was) was = 0;
		set(was + 1);
	}
	~Aside() { set(was); }
	Aside(const Aside&) = delete;
	Aside& operator=(const Aside&) = delete;
	static bool on(ID3D11DeviceContext* context) {
		UINT n = 0, size = sizeof n;
		return SUCCEEDED(context->GetPrivateData(mark(), &size, &n)) && size == sizeof n && n > 0;
	}

private:
	static const GUID& mark() {
		static const GUID g = {0x6f1d2c0a, 0x5b7e, 0x4d43, {0x9a, 0x11, 0x42, 0x6f, 0x6f, 0x73, 0x74, 0x48}};
		return g;
	}
	void set(UINT n) { n ? c->SetPrivateData(mark(), sizeof n, &n) : c->SetPrivateData(mark(), 0, nullptr); }
	ID3D11DeviceContext* c;
	UINT was = 0;
};

}  // namespace hook
}  // namespace rlcc
