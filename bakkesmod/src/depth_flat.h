// One picture's depth out of everything the game drew into it. The game turns away from its depth and back again a
// different number of times in every picture (a shadow or a light more), and it can empty it in between: no single copy
// is always the right one. So all copies of a picture are laid on each other, the nearest counts, and comes out as one
// plain texture (one number per pixel, as large as asked), whatever the game's own looks like: with edge smoothing
// (several samples per pixel), or drawn smaller than its texture.
// Used by the menu (depth.cpp) and by the montage editor (montage/grab.cpp).
#pragma once

#include <cstdint>
#include <string>
#include <vector>

struct ID3D11Device;
struct ID3D11DeviceContext;
struct ID3D11Texture2D;
struct ID3D11ShaderResourceView;
struct ID3D11RenderTargetView;
struct ID3D11PixelShader;
struct ID3D11VertexShader;
struct ID3D11Buffer;
struct ID3D11RasterizerState;
struct ID3D11DepthStencilState;

namespace rlcc {
namespace depth {

/** can a depth texture of this DXGI format be read? The format its copies are made in and the one they are read as */
bool formats(int format, int* copy, int* view);
/** a texture like the game's that a shader may read, and its view */
bool copyLike(ID3D11Device* dev, ID3D11Texture2D* game, ID3D11Texture2D** copy, ID3D11ShaderResourceView** view);

/** the part of the game's texture it really drew into (0..1): left, top, width, height */
struct Part {
	float x = 0, y = 0, w = 1, h = 1;
};
/** from the viewport it drew with; a strange one (a small light, a shadow) says nothing: false */
bool partOf(float vx, float vy, float vw, float vh, float tw, float th, float shape, Part* out);

/** what comes out: one number per pixel */
struct Plain {
	ID3D11Texture2D* tex = nullptr;
	ID3D11RenderTargetView* to = nullptr;
	ID3D11ShaderResourceView* view = nullptr;
	int w = 0, h = 0;
	bool make(ID3D11Device* dev, int width, int height);
	void drop();
};
/** a small one the processor can read, a little later */
class Small {
public:
	/** asked for a picture nobody has fetched yet */
	bool waiting() const { return waiting_; }
	bool ask(ID3D11DeviceContext* ctx, const Plain& from);
	/** 1: here it is, row by row; 0: not yet (wait: never) ; -1: lost */
	int fetch(ID3D11DeviceContext* ctx, bool wait, std::vector<float>* out);
	void drop();

private:
	ID3D11Texture2D* back_ = nullptr;
	int w_ = 0, h_ = 0;
	bool waiting_ = false;
};

class Flat {
public:
	static constexpr int kMost = 8;
	~Flat() { release(); }
	/** lays `n` copies on each other. The context's state is kept. False: not possible on this card */
	bool lay(ID3D11DeviceContext* ctx, ID3D11ShaderResourceView* const* copies, int n, const Part& part, const Plain& to);
	std::string takeLog();
	void release();

private:
	ID3D11PixelShader* shader(int samples);
	ID3D11Device* dev_ = nullptr;
	ID3D11VertexShader* vs_ = nullptr;
	ID3D11PixelShader *one_ = nullptr, *many_ = nullptr;
	ID3D11Buffer* cb_ = nullptr;
	ID3D11RasterizerState* raster_ = nullptr;
	ID3D11DepthStencilState* off_ = nullptr;
	int manySamples_ = 0;
	bool failed_ = false;
	std::string log_;
};

}  // namespace depth
}  // namespace rlcc
