#include "film.h"

#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstring>

#include <windows.h>
#include <d3d11.h>
#include <mfapi.h>
#include <mfidl.h>
#include <mfreadwrite.h>
#include <mferror.h>
#include <codecapi.h>

namespace montage {

namespace {
template <class T> void drop(T*& p) {
	if (p) p->Release();
	p = nullptr;
}
std::wstring wide(const std::string& s) {
	const int n = MultiByteToWideChar(CP_UTF8, 0, s.data(), int(s.size()), nullptr, 0);
	std::wstring w(n, 0);
	MultiByteToWideChar(CP_UTF8, 0, s.data(), int(s.size()), w.data(), n);
	return w;
}
std::string no(const char* what, HRESULT hr) {
	char b[120];
	std::snprintf(b, sizeof b, "%s (%08lx)", what, static_cast<unsigned long>(hr));
	return b;
}
struct Com {
	bool com = SUCCEEDED(CoInitializeEx(nullptr, COINIT_MULTITHREADED));
	bool mf = SUCCEEDED(MFStartup(MF_VERSION, MFSTARTUP_LITE));
	~Com() {
		if (mf) MFShutdown();
		if (com) CoUninitialize();
	}
};
}  // namespace

Sound loadSound(const std::string& file, float most, std::string* why) {
	Sound s;
	Com com;
	IMFSourceReader* r = nullptr;
	HRESULT hr = MFCreateSourceReaderFromURL(wide(file).c_str(), nullptr, &r);
	if (FAILED(hr)) {
		if (why) *why = no("the music cannot be read", hr);
		return s;
	}
	const DWORD one = DWORD(MF_SOURCE_READER_FIRST_AUDIO_STREAM);
	r->SetStreamSelection(DWORD(MF_SOURCE_READER_ALL_STREAMS), FALSE), r->SetStreamSelection(one, TRUE);
	IMFMediaType* t = nullptr;
	MFCreateMediaType(&t);
	t->SetGUID(MF_MT_MAJOR_TYPE, MFMediaType_Audio), t->SetGUID(MF_MT_SUBTYPE, MFAudioFormat_PCM);
	t->SetUINT32(MF_MT_AUDIO_BITS_PER_SAMPLE, 16), t->SetUINT32(MF_MT_AUDIO_SAMPLES_PER_SECOND, 48000), t->SetUINT32(MF_MT_AUDIO_NUM_CHANNELS, 2), t->SetUINT32(MF_MT_AUDIO_BLOCK_ALIGNMENT, 4), t->SetUINT32(MF_MT_AUDIO_AVG_BYTES_PER_SECOND, 192000);
	hr = r->SetCurrentMediaType(one, nullptr, t);
	drop(t);
	const size_t limit = size_t(most * 48000) * 2;
	while (SUCCEEDED(hr) && s.pcm.size() < limit) {
		DWORD flags = 0;
		IMFSample* x = nullptr;
		hr = r->ReadSample(one, 0, nullptr, &flags, nullptr, &x);
		if (x) {
			IMFMediaBuffer* b = nullptr;
			BYTE* p = nullptr;
			DWORD n = 0;
			if (SUCCEEDED(x->ConvertToContiguousBuffer(&b)) && SUCCEEDED(b->Lock(&p, nullptr, &n))) s.pcm.insert(s.pcm.end(), reinterpret_cast<short*>(p), reinterpret_cast<short*>(p) + n / 2), b->Unlock();
			drop(b), drop(x);
		}
		if (flags & MF_SOURCE_READERF_ENDOFSTREAM) break;
	}
	drop(r);
	if (FAILED(hr) && why) *why = no("the music cannot be read", hr);
	return s;
}

std::vector<float> beatsOf(const Sound& s) {
	std::vector<float> out;
	const size_t hop = 512, n = s.pcm.size() / 2 / hop;
	if (n < 60) return out;
	// how much louder the low end (kick, bass) and the rest get from one moment to the next
	std::vector<float> rise(n);
	float low = 0, before = 0, beforeAll = 0;
	for (size_t i = 0; i < n; i++) {
		double a = 0, b = 0;
		for (size_t k = 0; k < hop; k++) {
			const float x = float(s.pcm[(i * hop + k) * 2] + s.pcm[(i * hop + k) * 2 + 1]) / 65536.f;
			low += (x - low) * .02f;  // about 150 Hz
			a += double(low) * low, b += double(x) * x;
		}
		const float l = std::log(1e-6f + float(a / hop)), all = std::log(1e-6f + float(b / hop));
		rise[i] = i ? std::max(0.f, l - before) + .5f * std::max(0.f, all - beforeAll) : 0, before = l, beforeAll = all;
	}
	const int around = 43;  // half a second to each side
	float last = -1;
	for (int i = 2; i + 2 < int(n); i++) {
		float mean = 0;
		int c = 0;
		for (int k = std::max(0, i - around); k < std::min(int(n), i + around); k++) mean += rise[k], c++;
		mean /= float(c);
		if (rise[i] < mean * 2.2f + .12f || rise[i] < rise[i - 1] || rise[i] < rise[i + 1] || rise[i] < rise[i - 2] || rise[i] < rise[i + 2]) continue;
		const float at = float(i * hop) / float(s.rate);
		if (at - last < .18f) continue;
		out.push_back(at), last = at;
	}
	return out;
}

bool Film::start(const std::string& file, int w, int h, int fps, Sound sound, float soundFrom, float volume, std::string* why) {
	cancel();
	w_ = w & ~1, h_ = h & ~1, fps_ = fps, file_ = file, sound_ = std::move(sound), soundFrom_ = soundFrom, volume_ = volume;
	hasAudio_ = sound_.ok(), why_.clear(), written_ = 0, given_ = 0, end_ = false, stop_ = false;
	// ---- the file is opened on the thread that writes it; here only whether that works at all is waited for
	std::atomic<int> state{0};
	std::string err;
	run_ = true;
	th_ = std::thread([this, &state, &err] {
		Com com;
		IMFSinkWriter* wr = nullptr;
		IMFAttributes* at = nullptr;
		MFCreateAttributes(&at, 3);
		at->SetUINT32(MF_READWRITE_ENABLE_HARDWARE_TRANSFORMS, TRUE), at->SetUINT32(MF_SINK_WRITER_DISABLE_THROTTLING, TRUE);
		HRESULT hr = MFCreateSinkWriterFromURL(wide(file_).c_str(), nullptr, at, &wr);
		const char* step = "the file cannot be made";
		drop(at);
		IMFMediaType *o = nullptr, *i = nullptr;
		if (SUCCEEDED(hr)) {
			step = "no video encoder";
			MFCreateMediaType(&o);
			o->SetGUID(MF_MT_MAJOR_TYPE, MFMediaType_Video), o->SetGUID(MF_MT_SUBTYPE, MFVideoFormat_H264);
			const UINT32 rate = UINT32(std::min(80e6, double(w_) * h_ * fps_ * .19));
			o->SetUINT32(MF_MT_AVG_BITRATE, rate), o->SetUINT32(MF_MT_INTERLACE_MODE, MFVideoInterlace_Progressive), o->SetUINT32(MF_MT_MPEG2_PROFILE, eAVEncH264VProfile_High);
			MFSetAttributeSize(o, MF_MT_FRAME_SIZE, w_, h_), MFSetAttributeRatio(o, MF_MT_FRAME_RATE, fps_, 1), MFSetAttributeRatio(o, MF_MT_PIXEL_ASPECT_RATIO, 1, 1);
			hr = wr->AddStream(o, &video_);
			MFCreateMediaType(&i);
			i->SetGUID(MF_MT_MAJOR_TYPE, MFMediaType_Video), i->SetGUID(MF_MT_SUBTYPE, MFVideoFormat_RGB32), i->SetUINT32(MF_MT_INTERLACE_MODE, MFVideoInterlace_Progressive), i->SetUINT32(MF_MT_DEFAULT_STRIDE, UINT32(w_ * 4));
			MFSetAttributeSize(i, MF_MT_FRAME_SIZE, w_, h_), MFSetAttributeRatio(i, MF_MT_FRAME_RATE, fps_, 1), MFSetAttributeRatio(i, MF_MT_PIXEL_ASPECT_RATIO, 1, 1);
			if (SUCCEEDED(hr)) hr = wr->SetInputMediaType(video_, i, nullptr);
			drop(o), drop(i);
		}
		if (SUCCEEDED(hr) && hasAudio_) {
			step = "no sound encoder";
			MFCreateMediaType(&o), MFCreateMediaType(&i);
			for (IMFMediaType* t : {o, i}) t->SetGUID(MF_MT_MAJOR_TYPE, MFMediaType_Audio), t->SetUINT32(MF_MT_AUDIO_BITS_PER_SAMPLE, 16), t->SetUINT32(MF_MT_AUDIO_SAMPLES_PER_SECOND, 48000), t->SetUINT32(MF_MT_AUDIO_NUM_CHANNELS, 2);
			o->SetGUID(MF_MT_SUBTYPE, MFAudioFormat_AAC), o->SetUINT32(MF_MT_AUDIO_AVG_BYTES_PER_SECOND, 24000);
			i->SetGUID(MF_MT_SUBTYPE, MFAudioFormat_PCM), i->SetUINT32(MF_MT_AUDIO_BLOCK_ALIGNMENT, 4), i->SetUINT32(MF_MT_AUDIO_AVG_BYTES_PER_SECOND, 192000);
			hr = wr->AddStream(o, &audio_);
			if (SUCCEEDED(hr)) hr = wr->SetInputMediaType(audio_, i, nullptr);
			drop(o), drop(i);
		}
		if (SUCCEEDED(hr)) step = "the film cannot begin", hr = wr->BeginWriting();
		if (FAILED(hr)) {
			err = no(step, hr);
			drop(wr);
			state = -1;
			return;
		}
		writer_ = wr;
		state = 1;
		work();
		if (!stop_) {
			hr = wr->Finalize();
			if (FAILED(hr) && why_.empty()) why_ = no("the film could not be finished", hr);
		}
		wr->Release(), writer_ = nullptr;
	});
	while (!state) Sleep(2);
	if (state < 0) {
		th_.join(), run_ = false;
		if (why) *why = err;
		return false;
	}
	return true;
}

void Film::work() {
	auto* wr = static_cast<IMFSinkWriter*>(writer_);
	long long soundAt = 0;
	const auto sample = [&](DWORD stream, const void* data, DWORD bytes, LONGLONG at, LONGLONG len) {
		IMFMediaBuffer* b = nullptr;
		IMFSample* s = nullptr;
		BYTE* p = nullptr;
		HRESULT hr = MFCreateMemoryBuffer(bytes, &b);
		if (SUCCEEDED(hr) && SUCCEEDED(hr = b->Lock(&p, nullptr, nullptr))) std::memcpy(p, data, bytes), b->Unlock(), b->SetCurrentLength(bytes);
		if (SUCCEEDED(hr)) hr = MFCreateSample(&s);
		if (SUCCEEDED(hr)) s->AddBuffer(b), s->SetSampleTime(at), s->SetSampleDuration(len), hr = wr->WriteSample(stream, s);
		drop(s), drop(b);
		if (FAILED(hr) && why_.empty()) why_ = no("a picture could not be written", hr);
	};
	for (;;) {
		One o;
		{
			std::unique_lock<std::mutex> lk(mx_);
			cv_.wait(lk, [this] { return !in_.empty() || end_ || stop_; });
			if (stop_ || in_.empty()) break;
			o = std::move(in_.front());
			in_.pop_front();
		}
		cv_.notify_all();
		for (int k = 0; k < o.times && why_.empty(); k++, written_++) {
			const LONGLONG at = written_ * 10000000LL / fps_;
			sample(video_, o.px.data(), DWORD(o.px.size()), at, 10000000LL / fps_);
			// the sound goes along with the pictures
			const long long until = (written_ + 1) * 48000LL / fps_;
			if (hasAudio_ && until - soundAt >= 1024) {
				std::vector<short> part(size_t(until - soundAt) * 2);
				const long long from = (long long)(double(soundFrom_) * 48000) + soundAt, all = (long long)(sound_.pcm.size() / 2);
				for (size_t i = 0; i < part.size(); i++) {
					const long long a = from + (long long)(i / 2);
					part[i] = a >= 0 && a < all ? short(float(sound_.pcm[size_t(a) * 2 + (i & 1)]) * volume_) : short(0);
				}
				sample(audio_, part.data(), DWORD(part.size() * 2), soundAt * 10000000LL / 48000, (until - soundAt) * 10000000LL / 48000);
				soundAt = until;
			}
		}
		std::lock_guard<std::mutex> lk(mx_);
		if (spare_.size() < 6) spare_.push_back(std::move(o.px));
	}
}

void Film::collect(ID3D11DeviceContext* ctx, bool wait) {
	while (!asked_.empty()) {
		Back& b = back_[size_t(asked_.front())];
		D3D11_MAPPED_SUBRESOURCE m{};
		const HRESULT hr = ctx->Map(b.t, 0, D3D11_MAP_READ, wait ? 0 : D3D11_MAP_FLAG_DO_NOT_WAIT, &m);
		if (hr == DXGI_ERROR_WAS_STILL_DRAWING) return;
		One o;
		o.times = b.times;
		{
			std::unique_lock<std::mutex> lk(mx_);
			// the encoder is behind: the game waits, no picture is lost
			cv_.wait(lk, [this] { return in_.size() < 6 || !run_ || !why_.empty(); });
			if (!spare_.empty()) o.px = std::move(spare_.back()), spare_.pop_back();
		}
		o.px.resize(size_t(w_) * h_ * 4);
		if (SUCCEEDED(hr)) {
			for (int y = 0; y < h_; y++) std::memcpy(&o.px[size_t(y) * w_ * 4], static_cast<unsigned char*>(m.pData) + size_t(m.RowPitch) * y, size_t(w_) * 4);
			ctx->Unmap(b.t, 0);
		}
		asked_.pop_front();
		{
			std::lock_guard<std::mutex> lk(mx_);
			in_.push_back(std::move(o));
		}
		cv_.notify_all();
	}
}

void Film::frame(ID3D11DeviceContext* ctx, ID3D11Texture2D* picture, int times) {
	if (!run_ || !picture || times < 1) return;
	if (back_.empty()) {
		ID3D11Device* dev = nullptr;
		ctx->GetDevice(&dev);
		D3D11_TEXTURE2D_DESC d{};
		picture->GetDesc(&d);
		d.Usage = D3D11_USAGE_STAGING, d.BindFlags = 0, d.CPUAccessFlags = D3D11_CPU_ACCESS_READ, d.MiscFlags = 0;
		back_.resize(4);
		for (Back& b : back_) dev->CreateTexture2D(&d, nullptr, &b.t);
		dev->Release();
	}
	collect(ctx, asked_.size() >= back_.size());
	const int i = asked_.empty() ? 0 : (asked_.back() + 1) % int(back_.size());
	if (!back_[size_t(i)].t) return;
	ctx->CopyResource(back_[size_t(i)].t, picture);
	back_[size_t(i)].times = times;
	asked_.push_back(i);
	given_ += times;
}

std::string Film::finish(ID3D11DeviceContext* ctx) {
	if (!run_) return "";
	if (ctx) collect(ctx, true);
	{
		std::lock_guard<std::mutex> lk(mx_);
		end_ = true;
	}
	cv_.notify_all();
	if (th_.joinable()) th_.join();
	run_ = false;
	for (Back& b : back_) drop(b.t);
	back_.clear(), asked_.clear(), in_.clear(), spare_.clear();
	return why_;
}

void Film::cancel() {
	{
		std::lock_guard<std::mutex> lk(mx_);
		stop_ = true;
	}
	cv_.notify_all();
	if (th_.joinable()) th_.join();
	const bool was = run_;
	run_ = false;
	for (Back& b : back_) drop(b.t);
	back_.clear(), asked_.clear(), in_.clear(), spare_.clear();
	if (was) DeleteFileW(wide(file_).c_str());
}

}  // namespace montage
