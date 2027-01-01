// The montage editor's picture on the graphics card: out of the game's picture and its depth comes the film's picture.
// Knows nothing of the game (tools/montage_preview.cpp runs it with a made-up arena).
#pragma once

#include <map>
#include <string>
#include <vector>

#include "model.h"

struct ID3D11Device;
struct ID3D11DeviceContext;
struct ID3D11ShaderResourceView;
struct ID3D11Texture2D;

namespace montage {

struct V3 {
	float x = 0, y = 0, z = 0;
};
/** a car as a box: its middle, three axes (length 1), half lengths */
struct Box {
	V3 c, x{1, 0, 0}, y{0, 1, 0}, z{0, 0, 1};
	float hx = 60, hy = 43, hz = 20;
	bool star = false;
	int wheels = 0;            // that stand on the pitch: grass grows in front of them
	V3 wheel[4];               // their middles
	float wheelR[4] = {};
};
/** what the camera saw when the game drew this picture */
struct View {
	V3 eye, fwd{1, 0, 0}, right{0, 1, 0}, up{0, 0, 1};
	float tanX = 1, tanY = .5625f;
	std::vector<Box> cars;
	bool hasBall = false;
	V3 ball;
	float ballR = 93;
	float front = 90, frontBefore = 90;  // where the camera looked as this scene, and the one before, began
	float replay = 0, film = 0, fov = 90;  // where replay and film stood
	int scene = 0;
	bool settled = true;
	bool filming = false;  // seen while a film is made: a picture from before its start is not in it
	float far_ = .999f, near_ = -9.99f;  // the game's depth = far_ + near_ / distance
};
/** a point of the arena on the screen (0..1); false: behind the camera */
bool project(const View& v, V3 p, float* sx, float* sy);

/** what of the film stands in this picture */
struct Moment {
	const Scene* before = nullptr;  // while one scene changes into the next
	const Scene* now = nullptr;
	float uBefore = 0, u = 0, t = 1;  // seconds in each; how far the change is (0..1, 1: over)
	float clock = 0;                  // seconds of the film
	float front = 90, frontBefore = 90;  // where each scene's world is in front, when the scene leaves it open
	float beat = 0;                   // 0..1: a beat of the music just now
};

class Painter {
public:
	~Painter() { release(); }
	/** w, h: the film's picture. The caller's state of the context is kept. Null: not possible (log says why) */
	ID3D11ShaderResourceView* draw(ID3D11DeviceContext* ctx, ID3D11ShaderResourceView* color, ID3D11ShaderResourceView* depth, const View& v, const Moment& m, int w, int h);
	/** the same in another size beside it: the picture itself stays as it is */
	ID3D11ShaderResourceView* drawSmall(ID3D11DeviceContext* ctx, ID3D11ShaderResourceView* color, ID3D11ShaderResourceView* depth, const View& v, const Moment& m, int w, int h);
	bool wait = false;    // the film: no picture without its world
	std::string cache;    // a folder for the shaders that are made
	/** every world, one after the other, beside the game: later there is nothing to wait for */
	void prepare(ID3D11DeviceContext* ctx);
	bool making() const { return making_; }
	ID3D11Texture2D* texture() const { return out_; }
	ID3D11ShaderResourceView* view() const;
	// ---- small pictures for the editor: sheets of equal cells (0: scenes, 1: styles)
	struct Sheet {
		ID3D11ShaderResourceView* s = nullptr;
		int cw = 0, ch = 0, cols = 0, rows = 0;  // a cell, how many
	};
	/** part of a picture (0..1) small into a cell; the sheet is made anew when its cells get another size */
	bool keep(ID3D11DeviceContext* ctx, int sheet, int cell, int cw, int ch, ID3D11ShaderResourceView* from, float u0 = 0, float v0 = 0, float u1 = 1, float v1 = 1);
	/** a whole sheet as it was kept before (BGRA) */
	bool fill(ID3D11DeviceContext* ctx, int sheet, int cw, int ch, const unsigned char* px, int w, int h);
	Sheet sheet(int i) const;
	ID3D11Texture2D* sheetTexture(int i) const;
	/** how wide a word's or picture's own shape is to its height; 0: it was not drawn yet */
	float shapeOf(const Layer& l) const;
	float ballX = .5f, ballY = .5f, carX = .5f, carY = .5f;  // where they were in the last picture, for what follows them
	std::string takeLog();
	void release();

private:
	struct Target;
	struct Group;
	struct Pic {
		ID3D11ShaderResourceView* srv = nullptr;
		float shape = 1;  // width / height
		long long used = 0;
	};
	bool start(ID3D11DeviceContext* ctx);
	bool targets(int w, int h);
	void* shader(const char* name, const char* model, int world, bool things);
	bool ready(int world, bool things);
	Pic& picture(const std::string& file);
	Pic& word(const Layer& l);
	Pic& upload(Pic& p, const std::vector<unsigned>& px, int w, int h);
	struct State;
	State* s_ = nullptr;
	Sheet sheets_[2];
	bool sheetFor(int i, int cw, int ch);
	ID3D11Texture2D* out_ = nullptr;
	std::map<std::string, Pic> pics_;
	long long turn_ = 0;
	bool making_ = false;
	std::string log_;
};

}  // namespace montage
