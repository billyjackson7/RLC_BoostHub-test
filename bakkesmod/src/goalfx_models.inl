// The models of the ranked seasons' explosions (goalfx_gpu.cpp), made of plain triangles when a show is loaded: a kraken's
// arm, a crystal, a cut stone, a pyramid with its top, a hammer, a bomb. Nothing is taken from anybody.
struct Corner {
	float p[3], n[3], u, v, part, pad[3];
};
struct Mesh {
	std::vector<Corner> at;
	void tri(V3 a, V3 b, V3 c, float part, float u = 0, float v = 0) {  // flat
		V3 x = b - a, y = c - a, n = norm({x.y * y.z - x.z * y.y, x.z * y.x - x.x * y.z, x.x * y.y - x.y * y.x});
		for (const V3& q : {a, b, c}) at.push_back({{q.x, q.y, q.z}, {n.x, n.y, n.z}, u, v, part, {}});
	}
	void quad(V3 a, V3 b, V3 c, V3 d, float part, float u = 0, float v = 0) { tri(a, b, c, part, u, v), tri(a, c, d, part, u, v); }
	/** turned around z: radius over height, smooth */
	void lathe(const std::vector<std::array<float, 2>>& line, int sides, float part, V3 o = {}) {
		const auto corner = [&](size_t i, int k) {
			const float a = 6.2831853f * static_cast<float>(k) / static_cast<float>(sides), s = std::sin(a), c = std::cos(a);
			const auto &l = line[i ? i - 1 : 0], &h = line[std::min(line.size() - 1, i + 1)];
			const V3 n = norm({(h[1] - l[1]) * c, (h[1] - l[1]) * s, l[0] - h[0]});
			return Corner{{o.x + line[i][0] * c, o.y + line[i][0] * s, o.z + line[i][1]}, {n.x, n.y, n.z}, static_cast<float>(k) / sides, static_cast<float>(i) / static_cast<float>(line.size() - 1), part, {}};
		};
		for (size_t i = 0; i + 1 < line.size(); i++)
			for (int k = 0; k < sides; k++) {
				const Corner a = corner(i, k), b = corner(i, k + 1), c = corner(i + 1, k + 1), d = corner(i + 1, k);
				for (const Corner& q : {a, b, c, a, c, d}) at.push_back(q);
			}
	}
	/** a block with its edges taken off */
	void block(V3 o, V3 h, float e, float part) {
		const auto P = [&](float x, float y, float z) { return V3{o.x + x, o.y + y, o.z + z}; };
		const float X = h.x, Y = h.y, Z = h.z;
		for (float s : {-1.f, 1.f}) {
			quad(P(s * X, -Y + e, -Z + e), P(s * X, Y - e, -Z + e), P(s * X, Y - e, Z - e), P(s * X, -Y + e, Z - e), part);
			quad(P(-X + e, s * Y, -Z + e), P(X - e, s * Y, -Z + e), P(X - e, s * Y, Z - e), P(-X + e, s * Y, Z - e), part);
			quad(P(-X + e, -Y + e, s * Z), P(X - e, -Y + e, s * Z), P(X - e, Y - e, s * Z), P(-X + e, Y - e, s * Z), part);
			for (float t : {-1.f, 1.f}) {
				quad(P(s * X, t * (Y - e), -Z + e), P(s * (X - e), t * Y, -Z + e), P(s * (X - e), t * Y, Z - e), P(s * X, t * (Y - e), Z - e), part, 1);
				quad(P(s * X, -Y + e, t * (Z - e)), P(s * (X - e), -Y + e, t * Z), P(s * (X - e), Y - e, t * Z), P(s * X, Y - e, t * (Z - e)), part, 1);
				quad(P(-X + e, s * Y, t * (Z - e)), P(-X + e, s * (Y - e), t * Z), P(X - e, s * (Y - e), t * Z), P(X - e, s * Y, t * (Z - e)), part, 1);
				for (float w : {-1.f, 1.f}) tri(P(s * X, t * (Y - e), w * (Z - e)), P(s * (X - e), t * Y, w * (Z - e)), P(s * (X - e), t * (Y - e), w * Z), part, 1);
			}
		}
	}
};
V3 ringAt(float r, float a, float z) { return {r * std::cos(a), r * std::sin(a), z}; }

Mesh modelOf(int show, int rank) {
	Mesh m;
	constexpr float kTurn = 6.2831853f;
	if (show == 3) {  // an arm: u around, v along; the shader bends it
		const int rings = 44, sides = 16;
		for (int i = 0; i < rings; i++)
			for (int k = 0; k < sides; k++) {
				const auto c = [&](int y, int x) { Corner q{}; q.u = static_cast<float>(x) / sides, q.v = static_cast<float>(y) / rings; return q; };
				for (const Corner& q : {c(i, k), c(i, k + 1), c(i + 1, k + 1), c(i, k), c(i + 1, k + 1), c(i + 1, k)}) m.at.push_back(q);
			}
	} else if (show == 5 && rank == 4) {  // a brilliant: table, crown, girdle, pavilion
		const int n = 16;
		for (int k = 0; k < n; k++) {
			const float a = kTurn * k / n, b = kTurn * (k + 1) / n, h = (a + b) / 2;
			const float id = static_cast<float>(k) / n;
			m.tri({0, 0, .36f}, ringAt(.56f, a, .36f), ringAt(.56f, b, .36f), 0, id, 0);
			m.tri(ringAt(.56f, a, .36f), ringAt(.84f, h, .20f), ringAt(.56f, b, .36f), 0, id, .2f);
			m.tri(ringAt(.56f, a, .36f), ringAt(1, a, .03f), ringAt(.84f, h, .20f), 0, id, .3f);
			m.tri(ringAt(.56f, b, .36f), ringAt(.84f, h, .20f), ringAt(1, b, .03f), 0, id, .4f);
			m.tri(ringAt(.84f, h, .20f), ringAt(1, a, .03f), ringAt(1, b, .03f), 0, id, .5f);
			m.quad(ringAt(1, a, .03f), ringAt(1, a, -.03f), ringAt(1, b, -.03f), ringAt(1, b, .03f), 0, id, .55f);
			m.tri(ringAt(1, a, -.03f), ringAt(.42f, h, -.48f), ringAt(1, b, -.03f), 0, id, .6f);
			m.tri(ringAt(1, a, -.03f), ringAt(.01f, a, -.84f), ringAt(.42f, h, -.48f), 0, id, .7f);
			m.tri(ringAt(1, b, -.03f), ringAt(.42f, h, -.48f), ringAt(.01f, b, -.84f), 0, id, .8f);
			m.tri(ringAt(.42f, h, -.48f), ringAt(.01f, a, -.84f), ringAt(.01f, b, -.84f), 0, id, .9f);
		}
	} else if (show == 5) {  // a spike with six sides, one long
		static const float k6[6] = {1.f, .82f, 1.06f, .9f, 1.02f, .8f};
		for (int k = 0; k < 6; k++) {
			const int j = (k + 1) % 6;
			const float a = kTurn * k / 6, b = kTurn * (k + 1) / 6, z0 = .66f + .07f * (k % 3), z1 = .66f + .07f * (j % 3), id = k / 6.f;
			m.quad(ringAt(.085f * k6[k], a, 0), ringAt(.085f * k6[j], b, 0), ringAt(.105f * k6[j], b, z1), ringAt(.105f * k6[k], a, z0), 0, id, .3f);
			m.tri(ringAt(.105f * k6[k], a, z0), ringAt(.105f * k6[j], b, z1), {.02f, .012f, 1}, 0, id, .9f);
		}
	} else if (show == 7) {  // in courses, and the top on its own
		const int n = 13;
		for (int i = 0; i < n; i++) {
			const float a = 1 - static_cast<float>(i) / (n + 3), z = static_cast<float>(i) / (n + 3) * 1.25f, h = 1.25f / (n + 3);
			m.block({0, 0, z + h / 2}, {a, a, h / 2}, .012f, 0);
		}
		const float a = 3.f / 16, z = 1.25f * 13 / 16;
		for (int k = 0; k < 4; k++) {
			const float s = kTurn * (k + .5f) / 4, e = kTurn * (k + 1.5f) / 4, r = a * 1.41421f;
			m.tri(ringAt(r, s, z), ringAt(r, e, z), {0, 0, 1.25f}, 1, k / 4.f, 1), m.tri(ringAt(r, e, z), ringAt(r, s, z), {0, 0, z - .05f}, 1, k / 4.f, 0);
		}
	} else if (show == 9) {  // the hammer: struck along x, the handle up
		m.block({0, 0, 0}, {1, .52f, .55f}, .13f, 0);
		for (float s : {-1.f, 1.f}) m.block({s * .99f, 0, 0}, {.10f, .40f, .43f}, .06f, 1), m.block({s * .66f, 0, 0}, {.055f, .56f, .59f}, .035f, 1);
		m.lathe({{.15f, .50f}, {.19f, .56f}, {.19f, .66f}, {.125f, .74f}, {.11f, .80f}, {.105f, 2.0f}, {.125f, 2.04f}, {.17f, 2.10f}, {.19f, 2.22f}, {.15f, 2.34f}, {.0f, 2.38f}}, 24, 2);
	} else if (show == 10) {  // nose down: z 0 the nose
		m.lathe({{0, 0}, {.07f, .008f}, {.14f, .035f}, {.20f, .08f}, {.255f, .15f}, {.29f, .24f}, {.30f, .34f}, {.30f, .52f}}, 40, 0);
		m.lathe({{.30f, .52f}, {.312f, .525f}, {.312f, .575f}, {.30f, .58f}}, 40, 1);
		m.lathe({{.30f, .58f}, {.285f, .68f}, {.245f, .80f}, {.19f, .92f}, {.13f, 1.04f}, {.10f, 1.14f}, {.10f, 1.30f}, {0, 1.31f}}, 40, 0);
		for (int k = 0; k < 4; k++) {
			const float a = kTurn * (k + .5f) / 4, c = std::cos(a), s = std::sin(a), t = .012f;
			const auto P = [&](float r, float z, float w) { return V3{r * c - w * s, r * s + w * c, z}; };
			for (float w : {-t, t}) m.quad(P(.12f, .88f, w), P(.34f, 1.06f, w), P(.34f, 1.34f, w), P(.09f, 1.30f, w), 2);
			m.quad(P(.34f, 1.06f, -t), P(.34f, 1.06f, t), P(.34f, 1.34f, t), P(.34f, 1.34f, -t), 2), m.quad(P(.12f, .88f, -t), P(.12f, .88f, t), P(.34f, 1.06f, t), P(.34f, 1.06f, -t), 2);
		}
		m.lathe({{.325f, 1.12f}, {.345f, 1.12f}, {.345f, 1.34f}, {.325f, 1.34f}, {.325f, 1.12f}}, 40, 1);
	}
	return m;
}
UINT modelsOf(int show, int rank) {
	static const UINT kArms[8] = {2, 3, 4, 5, 6, 7, 8, 9}, kIce[8] = {7, 11, 14, 18, 1, 22, 26, 30};
	return show == 3 ? kArms[rank] : show == 5 ? kIce[rank] : 1;
}
