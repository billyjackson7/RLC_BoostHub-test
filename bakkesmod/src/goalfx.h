// BoostHub's own goal explosion: the ball falls into a black hole that bends the picture around it, the hole tears
// itself apart, and the arena
// becomes space with planets, and BOOSTHUB is forged out of the embers over the goal. It is no item of Rocket League's:
// it is drawn by this plugin into the finished picture, in the arena's space and behind what stands in front of it.
// Only for who has BoostHub, and never on Rocket League's servers (goalfx_game.cpp).
//
// This part knows the graphics card and nothing of the game, so tools/goalfx_bench.cpp draws the same beside it.
#pragma once

#include <cstdint>
#include <memory>
#include <string>
#include <vector>

struct ID3D11DeviceContext;
struct ID3D11ShaderResourceView;

namespace rlcc {
namespace goalfx {

/** the context a texture of the game's belongs to; give it back with letGo */
void contextOf(ID3D11ShaderResourceView* v, ID3D11DeviceContext** ctx);
void letGo(ID3D11DeviceContext* ctx);
/** the texture it draws into now; only to compare with */
void* targetOf(ID3D11DeviceContext* ctx);

// the show, in seconds from the goal
constexpr float kNova = .62f;    // the hole tears itself apart
constexpr float kName = .95f;    // the name begins to glow
constexpr float kBurn = 2.45f;   // and burns away again
constexpr float kEnd = 3.9f;

struct V3 {
	float x = 0, y = 0, z = 0;
};
inline V3 operator+(V3 a, V3 b) { return {a.x + b.x, a.y + b.y, a.z + b.z}; }
inline V3 operator-(V3 a, V3 b) { return {a.x - b.x, a.y - b.y, a.z - b.z}; }
inline V3 operator*(V3 a, float s) { return {a.x * s, a.y * s, a.z * s}; }
inline float dot(V3 a, V3 b) { return a.x * b.x + a.y * b.y + a.z * b.z; }

/** the game's camera: angles in radians, fov (radians) across the picture's width */
struct Camera {
	V3 eye, fwd, right, up;
	float tanH = 1, tanV = 1;
};
Camera camera(V3 eye, float pitch, float yaw, float roll, float fov, float width, float height);

/** where the ball went in -> where the show stands: before the goal's mouth, clear of floor and posts */
V3 centre(V3 ball);

/** where the name stands, chosen once: turned to who looks on, big enough to read, over the explosion */
struct Place {
	V3 at, right, up;  // right and up: half its width, half its height
};
Place place(const Camera& c, V3 centre, float aspect);
/** the camera goes on (the blast throws the car back): the name follows it softly and stays as big; dt in seconds */
Place follow(const Place& was, const Place& now, float dt);

/** a name as a picture (how much of each point is letter) and points on its letters */
struct Letters {
	uint32_t w = 0, h = 0;
	std::vector<uint8_t> cover;
	std::vector<float> points;  // x, y in -1..1
	float split = 2.f;          // from here on (0..1 across) it is red
	float aspect() const { return h ? static_cast<float>(w) / static_cast<float>(h) : 1.f; }
};
/** second: with which letter the part in red begins (0: none) */
Letters letters(const std::wstring& name, int second = 0);

/** the shaders of one show, made on any thread (it takes a moment). 0: BoostHub's own; 3, 5, 7, 9, 10: that ranked season's */
struct Program;
std::shared_ptr<const Program> program(int show = 0, int rank = 0);
bool hasShow(int show);
/** when a show goes off, seconds after the goal: the bomb takes its time */
float novaAt(int show);
bool good(const Program& p, std::string* why = nullptr);

struct Frame {
	float t = 0;  // seconds since the goal
	float seed = 0;
	Camera cam;
	V3 at;
	Place name;
	std::shared_ptr<const Letters> letters;
	// the arena's depth, zFar + zNear / distance (depth::Mask::whole). None: nothing hides the show, and the world stays
	ID3D11ShaderResourceView* depth = nullptr;
	float zFar = .999f, zNear = -9.99f;
	float hot[3] = {1.f, .36f, .10f}, mid[3] = {.95f, .035f, .03f}, deep[3] = {.22f, .003f, .012f};  // linear light
	int rank = -1;    // a ranked season's show: 0 bronze .. 7 Supersonic Legend (wear() sets its colours)
	int quality = 1;  // 0: for slow cards
	struct Body {
		V3 at;
		float reach = 0;
	} bodies[12];     // cars and the ball: they stay what they are when the world changes
	int count = 0;
};

/** the colours of a rank */
void wear(Frame* f, int rank);

class Painter {
public:
	Painter();
	Painter(const Painter&) = delete;
	Painter& operator=(const Painter&) = delete;
	~Painter();
	/** into what the context draws into now; everything it held before it holds after. false: not possible here */
	bool draw(ID3D11DeviceContext* ctx, const Program& p, const Frame& f);
	/** what one picture took on the graphics card, ms: the mean and the longest since the last call */
	bool takeTimes(double* mean, double* worst);
	std::string takeLog();
	void release();

private:
	struct Gpu;
	std::unique_ptr<Gpu> g_;
	std::string log_;
	bool said_ = false;
};

}  // namespace goalfx
}  // namespace rlcc
