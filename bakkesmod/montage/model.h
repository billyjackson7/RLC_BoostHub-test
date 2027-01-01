// The montage editor, without the game: a project is a row of scenes, a scene is a part of a replay with everything that
// is changed in it (world, car, ball, words, pictures, camera, speed). Files and the self test use only this.
#pragma once

#include <string>
#include <vector>

#include "json.h"

namespace montage {

using rlcc::Json;

struct Rgb {
	float r = 1, g = 1, b = 1;
};

enum ThingKind { Cube, Sphere, Ring, Pillar, Gate, kThings };
enum Stuff { NeonEdges, Glow, Glass, Solid, Mirror, kStuffs };
enum World { Real, Void, Hole, Room, Space, Wormhole, Sunset, Inferno, Aurora, Rain, Lines, Picture, kWorlds };
enum Skin { Own, Paint, Chrome, Gold, Lava, Galaxy, Neon, Hologram, Ice, SkinPicture, kSkins };
enum Trans { Cut, Flash, Fade, Portal, Swirl, Slide, Glitch, kTrans };
enum Place { Behind, Front, InWorld };
enum Anchor { Screen, AtBall, AtCar };
enum Anim { Still, Pop, Rise, Type, Pulse, Through, kAnims };
enum CamMode { Game, Chase, Orbit, Keys };

/** a word or a picture */
struct Layer {
	int kind = 0;  // 0 a word, 1 a picture
	std::string text = "PEAK", font = "Impact", file;
	int place = Behind, anchor = Screen, anim = Pop;
	float x = 0, y = 0, size = .42f, turn = 0, alpha = 1;  // -1..1 from the middle; size: share of the picture's width
	Rgb color{1, 1, 1}, edge{1, .15f, .1f};
	float glow = .8f;
	float from = 0, to = 1;  // share of the scene
};

/** a piece of the player's own world: it stands in the arena (its units: 4096 to a side wall, 5120 to a goal) */
struct Thing {
	int kind = Cube, stuff = NeonEdges;
	std::string name;
	float x = 0, y = 0, z = 900, w = 400, d = 400, h = 400;  // place, size
	float yaw = 0, pitch = 0, spin = 0, hover = 0, pulse = 0;
	Rgb color{.1f, .9f, 1}, inner{.02f, .05f, .12f};
	float glow = 1, thick = .06f;
	int copies = 1;                        // the same again and again, each one so much further on
	float stepX = 0, stepY = 0, stepZ = 0, stepYaw = 0, grow = 0;
	bool hidden = false;
};

struct Look {
	int world = Real;
	float cell = 512, line = 1, shine = 1, roomW = 1, roomL = 1, roomH = 1, fog = 1, detail = 1;  // the world's own numbers
	bool floor = true, walls = true, roof = true;
	float mix = 1, speed = 1, angle = 0;  // how much of the world is another one; its pace; where it stands (degrees)
	Rgb c1{.02f, .02f, .03f}, c2{.85f, .95f, 1.f}, c3{.25f, .5f, 1.f};
	float dive0 = .1f, dive1 = .5f;  // how close the hole, the sun, the tunnel is: at the start, at the end
	std::string picture;             // for World::Picture
	// the real arena
	float light = 1, sat = 1, contrast = 1, tint = 0;
	Rgb tintColor{1, .1f, .08f};
	// the cars
	int skin = Own;
	float skinMix = 1, skinScale = 1;
	Rgb s1{.1f, .5f, 1.f}, s2{1, 1, 1};
	std::string skinPicture;
	float carLight = 1, carSat = 1, rim = 0;
	Rgb rimColor{1, 1, 1};
	bool ahead = false;      // the other world turns along: the hole is always in front
	bool allCars = true;  // else only the scene's own car stands out
	// the ball
	int ballSkin = Own;
	Rgb b1{1, 1, 1}, b2{.3f, .3f, .3f};
	float ballLight = 1, ballRim = 0;
	float keep = .8f;  // boost and light around car and ball stay
	// the whole picture
	float zoom0 = 1, zoom1 = 1, shake = 0, chroma = 0, grain = 0, vignette = .25f, bars = 0, beat = 0;
};

struct CamKey {
	float at = 0;  // seconds of the replay
	float x = 0, y = 0, z = 0, pitch = 0, yaw = 0, roll = 0, fov = 90;
};
struct Cam {
	int mode = Game;
	float dist = 270, height = 100, angle = -4, side = 0, orbit = 0, fov = 100, stiff = .6f;
	std::vector<CamKey> keys;
};

/** any number (or colour) of a scene that changes while it runs: "look.light", "cam.dist", "layer0.x", "thing2.color" */
struct Point {
	float u = 0;  // share of the scene, 0..1
	float v[3] = {};
	int ease = 1;  // on the way to the next one: 0 straight, 1 soft, 2 jump, 3 swing past it
};
struct Track {
	std::string path;
	std::vector<Point> points;
};

struct Scene {
	std::vector<Thing> things;
	std::vector<Track> tracks;
	std::string replay;       // file
	std::string map;          // the stadium it plays in, "" the replay's own
	float from = 0, to = 4;   // seconds of the replay
	float front = 999;        // where the other world is in front (degrees); 999: where the camera looks as the scene begins
	float speed0 = 1, speed1 = 1;
	std::string star;         // the player whose car it is about; "": the one the game shows
	Look look;
	Cam cam;
	std::vector<Layer> layers;
	int trans = Cut;          // how it begins
	float transLen = .5f;
	std::string preset;       // a car of BoostHub's garage: the car itself is another one in this scene
	bool dye = false;         // the game's own paint in any colour
	Rgb dye1{1, .2f, .1f}, dye2{.05f, .05f, .06f};
};

struct Project {
	std::string name = "Montage";
	bool tall = true;
	int height = 1920, fps = 60;
	std::string music;
	float musicFrom = 0, musicVolume = .9f;
	std::vector<Scene> scenes;
};

/** seconds of a scene in the film (speed runs evenly from speed0 to speed1) */
float lengthOf(const Scene& s);
/** the replay's second at `u` seconds of the scene, and how fast it runs there */
float replayAt(const Scene& s, float u);
float speedAt(const Scene& s, float u);
/** the other way round: seconds of the scene at a second of the replay */
float sceneAt(const Scene& s, float replay);
float lengthOf(const Project& p);
/** the film's picture in points */
void sizeOf(const Project& p, int* w, int* h);
/** which scene stands at `t` seconds of the film, and how far in it is; -1: none */
int sceneOf(const Project& p, float t, float* u);
float startOf(const Project& p, int scene);
/** the scene as it is at a share (0..1) of it: every track put in */
Scene at(const Scene& s, float share);
/** a value by its name: how many numbers it has (0: no such one) */
int read(const Scene& s, const std::string& path, float (&v)[3]);
bool write(Scene& s, const std::string& path, const float (&v)[3]);
/** a point at this share with the value the scene has there now (or takes the one that is there away) */
void toggleKey(Scene& s, const std::string& path, float share);
/** the value was changed at this share: a point follows when the number has some, else the number itself */
void change(Scene& s, const std::string& path, float share, const float (&v)[3]);
const Track* trackOf(const Scene& s, const std::string& path);
/** two scenes out of one at `u` seconds; false: too close to an end */
bool split(Project& p, int scene, float u);

/** the camera on its keys: a smooth line through all of them */
CamKey keyAt(const std::vector<CamKey>& keys, float at);

/** numbers as they may be: whatever a file holds, nothing here breaks */
void tidy(Project& p);
Json toJson(const Project& p);
Project fromJson(const Json& j);

/** ready-made looks */
struct Style {
	const char *id, *de, *en;
	Look look;
	int trans;
};
const std::vector<Style>& styles();

}  // namespace montage
