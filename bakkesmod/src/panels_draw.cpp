#include "panels_draw.h"

#include <algorithm>
#include <cfloat>
#include <cmath>

#include "ui_kit.h"

namespace rlcc {
namespace panels {

void draw(ImDrawList* dl, const ui::NoticeStyle& st, const Set& set, bool match, bool practice, float sw, float sh, float used[notices::kPositions]) {
	if (!st.title || !st.sub || !st.main) return;
	for (const Panel& p : set.list) {
		if (!shows(p, match, practice)) continue;
		const float s = st.s * p.scale;
		const float pad = p.box ? std::round(14.f * s) : 0.f;
		const float gap = std::round(6.f * s), between = std::round(22.f * s), barH = std::max(3.f, std::round(5.f * s));
		const float wrap = std::round(460.f * s);
		const uint32_t accent = p.color ? p.color : 0xFFFFFFu;
		// a panel without a box is a word over the pitch: its title is what is read
		ImFont* fTitle = p.box ? st.title : st.main;
		const float pxTitle = std::round((p.box ? st.titlePx * 1.05f : st.mainPx) * p.scale);
		const int align = notices::align(p.pos);

		struct Row {
			ImFont* font;
			float px;
			ImVec2 text, value;
			float h;
		};
		std::vector<Row> rows;
		ImVec2 title(0.f, 0.f);
		if (!p.title.empty()) title = fTitle->CalcTextSizeA(pxTitle, FLT_MAX, 0.f, p.title.c_str());
		float inner = title.x, h = title.y;
		for (const Line& l : p.lines) {
			Row r;
			r.font = l.scale > 1.2f ? st.main : st.sub;
			r.px = std::round((l.scale > 1.2f ? st.mainPx : st.subPx * 0.9f * l.scale) * p.scale);
			r.value = l.value.empty() ? ImVec2(0.f, 0.f) : r.font->CalcTextSizeA(r.px, FLT_MAX, 0.f, l.value.c_str());
			const float room = std::max(60.f * s, wrap - (l.value.empty() ? 0.f : r.value.x + between));
			r.text = l.text.empty() ? ImVec2(0.f, 0.f) : r.font->CalcTextSizeA(r.px, FLT_MAX, room, l.text.c_str());
			r.h = std::max(r.text.y, r.value.y);
			if (l.bar >= 0.f) r.h += barH + (r.h > 0.f ? gap : 0.f);
			const float w = r.text.x + (l.value.empty() ? 0.f : r.value.x + (l.text.empty() ? 0.f : between));
			inner = std::max(inner, l.bar >= 0.f ? std::max(w, std::round(180.f * s)) : w);
			h += r.h + (h > 0.f ? gap : 0.f);
			rows.push_back(r);
		}
		inner = std::ceil(inner);
		const float w = inner + pad * 2.f;
		h = std::ceil(h) + pad * 2.f;
		const notices::Spot at = place(p, sw, sh, w, h, used);
		if (p.box) {
			dl->AddRectFilled(ImVec2(at.x, at.y), ImVec2(at.x + w, at.y + h), ui::rgb(0x0B0D12, 0.62f), std::round(9.f * s));
			dl->AddRect(ImVec2(at.x, at.y), ImVec2(at.x + w, at.y + h), ui::rgb(0xFFFFFF, 0.10f), std::round(9.f * s));
		}
		const float x0 = at.x + pad;
		// in a box everything stands left; a free word lines up with its side of the screen
		auto xFor = [&](float width) { return p.box || align < 0 ? x0 : align > 0 ? x0 + inner - width : x0 + std::round((inner - width) * 0.5f); };
		auto draw = [&](ImFont* f, float px, ImVec2 pos, uint32_t col, const std::string& t, float wr) {
			const float o = st.outline();
			dl->AddText(f, px, ImVec2(pos.x + o * 0.5f, pos.y + o * 1.5f), ui::rgb(0x000000, p.box ? 0.4f : 0.7f), t.c_str(), nullptr, wr);
			dl->AddText(f, px, pos, ui::rgb(col), t.c_str(), nullptr, wr);
		};
		float y = at.y + pad;
		if (!p.title.empty()) {
			draw(fTitle, pxTitle, ImVec2(xFor(title.x), y), accent, p.title, 0.f);
			y += title.y;
		}
		for (size_t i = 0; i < rows.size(); i++) {
			const Line& l = p.lines[i];
			const Row& r = rows[i];
			if (i > 0 || !p.title.empty()) y += gap;
			const float textH = std::max(r.text.y, r.value.y);
			// a colour belongs to the value; to the text when it stands alone
			const uint32_t own = l.color ? l.color : 0xF2F3F6u;
			if (!l.text.empty()) draw(r.font, r.px, ImVec2(l.value.empty() ? xFor(r.text.x) : x0, y), l.value.empty() ? own : 0xC8CDD6u, l.text, l.value.empty() ? wrap : std::max(60.f * s, wrap - r.value.x - between));
			if (!l.value.empty()) draw(r.font, r.px, ImVec2(x0 + inner - r.value.x, y), own, l.value, 0.f);
			if (l.bar >= 0.f) {
				const float by = y + textH + (textH > 0.f ? gap : 0.f);
				ui::noticeBar(dl, st, ImVec2(x0, by), ImVec2(x0 + inner, by + barH), l.bar, ui::rgb(l.color ? l.color : accent), 1.f);
			}
			y += r.h;
		}
	}
}

}  // namespace panels
}  // namespace rlcc
