// What of the graphics card's context is changed by whoever of ours draws in the middle of the game's picture, kept and
// put back piece by piece: a moving decal (anim_gpu.cpp), the goal explosion (goalfx_gpu.cpp), the game's depth laid flat
// (depth_flat.cpp, in the montage editor's DLL, too).
//
// Never SwapDeviceContextState: after it Windows writes its own functions into the context's table again, and who looks at
// the game's drawing there (depth.cpp, montage/grab.cpp) misses the rest of the picture. In the menu the platform lay over
// the car, in a match the goal explosion went and came, in the editor the cut-outs were gone: one picture in so many.
#pragma once

#include <d3d11_1.h>

#include <algorithm>

#include "hook_order.h"

namespace rlcc {
namespace goalfx {

struct Kept {
	static constexpr UINT kViews = D3D11_COMMONSHADER_INPUT_RESOURCE_SLOT_COUNT, kOurs = 16;  // ours: slots we read from ourselves
	static constexpr UINT kTargets = D3D11_SIMULTANEOUS_RENDER_TARGET_COUNT, kRects = D3D11_VIEWPORT_AND_SCISSORRECT_OBJECT_COUNT_PER_PIPELINE, kWrites = D3D11_PS_CS_UAV_REGISTER_COUNT;
	template <class T>
	struct Stage {
		T* shader = nullptr;
		ID3D11ClassInstance* part[256] = {};
		UINT parts = 256;
	};
	/** what a stage reads. All of it: a texture that is drawn into is taken out of every slot it is read from, wherever that is */
	struct Reads {
		ID3D11ShaderResourceView* v[kViews] = {};
		UINT most(UINT least) const {
			UINT n = kViews;
			while (n > least && !v[n - 1]) n--;
			return n;
		}
	};
	/** numbers can be a piece of a bigger buffer */
	struct Numbers {
		ID3D11Buffer* b = nullptr;
		UINT from = 0, count = 0;
		bool piece() const { return b && (from || (count && count < D3D11_REQ_CONSTANT_BUFFER_ELEMENT_COUNT)); }
	};
	const hook::Aside aside;  // first in, last out: nothing of this is the game's drawing
	ID3D11DeviceContext* c;
	ID3D11DeviceContext1* c1 = nullptr;
	ID3D11RenderTargetView* rt[kTargets] = {};
	ID3D11DepthStencilView* ds = nullptr;
	ID3D11UnorderedAccessView* write[kWrites] = {};
	UINT views = kRects, rects = kRects, mask = 0, ref = 0;
	D3D11_VIEWPORT view[kRects] = {};
	D3D11_RECT rect[kRects] = {};
	ID3D11RasterizerState* raster = nullptr;
	ID3D11BlendState* blend = nullptr;
	float factor[4] = {};
	ID3D11DepthStencilState* depth = nullptr;
	ID3D11InputLayout* layout = nullptr;
	D3D11_PRIMITIVE_TOPOLOGY top = D3D11_PRIMITIVE_TOPOLOGY_UNDEFINED;
	ID3D11Predicate* only = nullptr;  // "draw only if that was seen": would hold for ours, too
	BOOL onlyIf = FALSE;
	Stage<ID3D11VertexShader> vs;
	Stage<ID3D11PixelShader> ps;
	Stage<ID3D11GeometryShader> gs;
	Stage<ID3D11HullShader> hs;
	Stage<ID3D11DomainShader> dom;
	Numbers vcb, pcb;
	ID3D11SamplerState *vsm[2] = {}, *psm[2] = {};
	Reads vsr, psr, gsr, hsr, dsr, csr;

	explicit Kept(ID3D11DeviceContext* ctx) : aside(ctx), c(ctx) {
		c->QueryInterface(__uuidof(ID3D11DeviceContext1), reinterpret_cast<void**>(&c1));
		c->OMGetRenderTargets(kTargets, rt, &ds), c->OMGetRenderTargetsAndUnorderedAccessViews(0, nullptr, nullptr, 0, kWrites, write);
		c->RSGetViewports(&views, view), c->RSGetScissorRects(&rects, rect), c->RSGetState(&raster);
		c->OMGetBlendState(&blend, factor, &mask), c->OMGetDepthStencilState(&depth, &ref);
		c->IAGetInputLayout(&layout), c->IAGetPrimitiveTopology(&top), c->GetPredication(&only, &onlyIf);
		c->VSGetShader(&vs.shader, vs.part, &vs.parts), c->PSGetShader(&ps.shader, ps.part, &ps.parts), c->GSGetShader(&gs.shader, gs.part, &gs.parts);
		c->HSGetShader(&hs.shader, hs.part, &hs.parts), c->DSGetShader(&dom.shader, dom.part, &dom.parts);
		if (c1) c1->VSGetConstantBuffers1(0, 1, &vcb.b, &vcb.from, &vcb.count), c1->PSGetConstantBuffers1(0, 1, &pcb.b, &pcb.from, &pcb.count);
		else c->VSGetConstantBuffers(0, 1, &vcb.b), c->PSGetConstantBuffers(0, 1, &pcb.b);
		c->VSGetSamplers(0, 2, vsm), c->PSGetSamplers(0, 2, psm);
		c->VSGetShaderResources(0, kViews, vsr.v), c->PSGetShaderResources(0, kViews, psr.v), c->GSGetShaderResources(0, kViews, gsr.v);
		c->HSGetShaderResources(0, kViews, hsr.v), c->DSGetShaderResources(0, kViews, dsr.v), c->CSGetShaderResources(0, kViews, csr.v);
		c->GSSetShader(nullptr, nullptr, 0), c->HSSetShader(nullptr, nullptr, 0), c->DSSetShader(nullptr, nullptr, 0), c->IASetInputLayout(nullptr);
		if (only) c->SetPredication(nullptr, FALSE);
	}
	Kept(const Kept&) = delete;
	Kept& operator=(const Kept&) = delete;
	~Kept() {
		ID3D11ShaderResourceView* none[kOurs] = {};  // nothing is still read when it is drawn into again
		c->VSSetShaderResources(0, kOurs, none), c->PSSetShaderResources(0, kOurs, none);
		UINT first = 0, last = kWrites;
		while (first < kWrites && !write[first]) first++;
		while (last > first && !write[last - 1]) last--;
		if (first < last) {
			UINT keep[kWrites];  // -1: a counter stays as it is
			std::fill(keep, keep + kWrites, ~0u);
			c->OMSetRenderTargetsAndUnorderedAccessViews(first, rt, ds, first, last - first, write + first, keep);
		} else {
			c->OMSetRenderTargets(kTargets, rt, ds);
		}
		c->RSSetViewports(views, view), c->RSSetScissorRects(rects, rect), c->RSSetState(raster);
		c->OMSetBlendState(blend, factor, mask), c->OMSetDepthStencilState(depth, ref);
		c->IASetInputLayout(layout), c->IASetPrimitiveTopology(top);
		if (only) c->SetPredication(only, onlyIf);
		c->VSSetShader(vs.shader, vs.part, vs.parts), c->PSSetShader(ps.shader, ps.part, ps.parts), c->GSSetShader(gs.shader, gs.part, gs.parts);
		c->HSSetShader(hs.shader, hs.part, hs.parts), c->DSSetShader(dom.shader, dom.part, dom.parts);
		if (c1 && vcb.piece()) c1->VSSetConstantBuffers1(0, 1, &vcb.b, &vcb.from, &vcb.count);
		else c->VSSetConstantBuffers(0, 1, &vcb.b);
		if (c1 && pcb.piece()) c1->PSSetConstantBuffers1(0, 1, &pcb.b, &pcb.from, &pcb.count);
		else c->PSSetConstantBuffers(0, 1, &pcb.b);
		c->VSSetSamplers(0, 2, vsm), c->PSSetSamplers(0, 2, psm);
		c->VSSetShaderResources(0, vsr.most(kOurs), vsr.v), c->PSSetShaderResources(0, psr.most(kOurs), psr.v);
		if (const UINT n = gsr.most(0)) c->GSSetShaderResources(0, n, gsr.v);
		if (const UINT n = hsr.most(0)) c->HSSetShaderResources(0, n, hsr.v);
		if (const UINT n = dsr.most(0)) c->DSSetShaderResources(0, n, dsr.v);
		if (const UINT n = csr.most(0)) c->CSSetShaderResources(0, n, csr.v);
		all(rt), all(write), all(vsm), all(psm), all(vsr.v), all(psr.v), all(gsr.v), all(hsr.v), all(dsr.v), all(csr.v);
		one(ds), one(raster), one(blend), one(depth), one(layout), one(only), one(vcb.b), one(pcb.b), one(c1);
		stage(vs), stage(ps), stage(gs), stage(hs), stage(dom);
	}

private:
	template <class I>
	static void one(I* p) {
		if (p) p->Release();
	}
	template <class I, size_t N>
	static void all(I* (&p)[N]) {
		for (I* x : p) one(x);
	}
	template <class T>
	static void stage(Stage<T>& s) {
		one(s.shader);
		for (UINT i = 0; i < s.parts && i < 256; i++) one(s.part[i]);
	}
};

}  // namespace goalfx
}  // namespace rlcc
