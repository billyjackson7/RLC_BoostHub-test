# BoostHub's BakkesMod plugin (RLCareerCore.dll) and its self test.
#
#   scripts\build-bakkesmod.cmd        finds Visual Studio, builds, runs the self test, copies the DLL
#
# The BakkesMod SDK comes from your BakkesMod install (or -DBAKKESMOD_SDK=<dir>). ImGui is taken from the
# SDK's imgui_bm.zip (MIT) and unpacked into third_party\ at configure time; nothing is downloaded.
cmake_minimum_required(VERSION 3.20)
project(RLCareerCore LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

if(NOT CMAKE_SIZEOF_VOID_P EQUAL 8)
  message(FATAL_ERROR "Build for x64 (Rocket League and BakkesMod are 64-bit).")
endif()

set(BAKKESMOD_SDK "$ENV{APPDATA}/bakkesmod/bakkesmod/bakkesmodsdk" CACHE PATH "BakkesMod SDK folder (include/, lib/, imgui_bm.zip)")
file(TO_CMAKE_PATH "${BAKKESMOD_SDK}" BAKKESMOD_SDK)

if(MSVC)
  add_compile_options(/utf-8 /W3 /permissive- /EHsc /MP)
  # __FILE__ (BakkesMod's plugin macro puts it into the DLL) without the build machine's folders: no user name in
  # a published DLL. /d1trimfile cuts the given prefix off every source path.
  file(TO_NATIVE_PATH "${CMAKE_CURRENT_SOURCE_DIR}/" RLCC_SRC_PREFIX)
  add_compile_options("/d1trimfile:${RLCC_SRC_PREFIX}")
  add_compile_definitions(_CRT_SECURE_NO_WARNINGS NOMINMAX WIN32_LEAN_AND_MEAN)
endif()

# ---------------------------------------------------------------- the parts without the game (tested on their own)
add_library(rlcc_core STATIC
  src/json.cpp
  src/loadout_code.cpp
  src/preset.cpp
  src/util.cpp
  src/protocol.cpp
  src/catalog.cpp
  src/stage.cpp src/scene.cpp src/itemshow.cpp src/moves.cpp src/leave.cpp src/party.cpp src/postmatch.cpp
  src/forfeit.cpp
  src/kickoff.cpp
  src/binds.cpp
  src/notices.cpp
  src/board.cpp
  src/stream.cpp
  src/panels.cpp
  src/caster.cpp
  src/match_length.cpp
  src/overtime.cpp
  src/coop.cpp
  src/botnames.cpp
  src/report.cpp
  src/next_match.cpp
  src/keys.cpp
  src/uobj.cpp
  src/ingame_page.cpp
  src/depth_fit.cpp
  src/gamemenu.cpp
  src/titlefx.cpp
  src/mech.cpp
  src/wraps.cpp
  src/anthem.cpp
  src/anim.cpp)
target_include_directories(rlcc_core PUBLIC src)

add_executable(rlcc_selftest test/selftest.cpp src/freeze.cpp src/anim_gpu.cpp src/depth.cpp src/depth_flat.cpp)
target_include_directories(rlcc_selftest PRIVATE "${CMAKE_CURRENT_BINARY_DIR}/generated")
target_link_libraries(rlcc_selftest PRIVATE rlcc_core d3d11)

# the mechanics training, driven by RocketSim (scripts/mechanics)
add_executable(rlcc_mech_sim tools/mech_sim.cpp)
target_link_libraries(rlcc_mech_sim PRIVATE rlcc_core)

# ---------------------------------------------------------------- the plugin
# the effects of moving decals: the text the editor's shader is made of, too, stands once, in decal-fx.js. A compiler
# takes no string longer than 16 KB: every function is one of its own
set(DECAL_FX "${CMAKE_CURRENT_SOURCE_DIR}/../core/plugins/car-presets/decal-fx.js")
set_property(DIRECTORY APPEND PROPERTY CMAKE_CONFIGURE_DEPENDS "${DECAL_FX}")
file(READ "${DECAL_FX}" FX_TEXT)
string(REPLACE "\r\n" "\n" FX_TEXT "${FX_TEXT}")
string(FIND "${FX_TEXT}" "/*FX-BEGIN*/ `" FX_FROM)
string(FIND "${FX_TEXT}" "` /*FX-END*/" FX_TO)
if(FX_FROM LESS 0 OR FX_TO LESS FX_FROM)
  message(FATAL_ERROR "The effects were not found in ${DECAL_FX}.")
endif()
math(EXPR FX_FROM "${FX_FROM} + 14")
math(EXPR FX_LENGTH "${FX_TO} - ${FX_FROM}")
string(SUBSTRING "${FX_TEXT}" ${FX_FROM} ${FX_LENGTH} FX_TEXT)
string(REPLACE "\n\n" "\n)FX\"\nR\"FX(\n" FX_TEXT "${FX_TEXT}")
file(CONFIGURE OUTPUT "${CMAKE_CURRENT_BINARY_DIR}/generated/decal_fx.inc" CONTENT "R\"FX(\n${FX_TEXT})FX\"\n" @ONLY)

option(RLCC_PLUGIN "Build the BakkesMod plugin (needs the BakkesMod SDK)" ON)
if(RLCC_PLUGIN)
  if(NOT EXISTS "${BAKKESMOD_SDK}/include/bakkesmod/plugin/bakkesmodplugin.h")
    message(FATAL_ERROR "BakkesMod SDK not found in ${BAKKESMOD_SDK}. Install BakkesMod or pass -DBAKKESMOD_SDK=<folder>.")
  endif()

  set(IMGUI_DIR "${CMAKE_CURRENT_SOURCE_DIR}/third_party/imgui")
  if(NOT EXISTS "${IMGUI_DIR}/imgui.cpp")
    message(STATUS "Unpacking ImGui from ${BAKKESMOD_SDK}/imgui_bm.zip")
    file(ARCHIVE_EXTRACT INPUT "${BAKKESMOD_SDK}/imgui_bm.zip" DESTINATION "${CMAKE_CURRENT_SOURCE_DIR}/third_party")
  endif()

  add_library(RLCareerCore SHARED
    src/plugin.cpp
    src/freeze.cpp
    src/dump.cpp
    src/live.cpp
    src/wraps_game.cpp
    src/anim_gpu.cpp
    src/anim_game.cpp
    src/pictures_game.cpp
    src/showroom.cpp
    src/showroom_ui.cpp
    src/forfeit_game.cpp
    src/kickoff_game.cpp
    src/binds_game.cpp
    src/notices_game.cpp
    src/board_game.cpp
    src/stream_game.cpp
    src/panels_game.cpp
    src/panels_draw.cpp
    src/caster_game.cpp
    src/ingame.cpp
    src/pads.cpp
    src/still.cpp
    src/depth.cpp src/depth_flat.cpp
    src/ingame_game.cpp
    src/itemshow_game.cpp
    src/moves_game.cpp
    src/leave_game.cpp src/party_game.cpp
    src/matchlen_game.cpp
    src/crowd_game.cpp
    src/anthem_game.cpp
    src/goalfx_gpu.cpp
    src/goalfx_game.cpp
    src/rumble_game.cpp
    src/botchat_game.cpp
    src/report_game.cpp
    src/nextmatch_game.cpp
    src/gamemenu_game.cpp
    src/gamemenu_ui.cpp
    src/gamemenu_draw.cpp
    src/titlefx_game.cpp
    src/teamnames_game.cpp
    src/botnames_game.cpp
    src/hubplugin_game.cpp
    src/coop_game.cpp
    src/training_game.cpp
    src/mech_game.cpp
    src/mech_draw.cpp
    src/editor_state.cpp
    src/editor.cpp
    ${IMGUI_DIR}/imgui.cpp
    ${IMGUI_DIR}/imgui_draw.cpp
    ${IMGUI_DIR}/imgui_widgets.cpp)
  target_include_directories(RLCareerCore PRIVATE src "${CMAKE_CURRENT_BINARY_DIR}/generated" "${IMGUI_DIR}" "${BAKKESMOD_SDK}/include")
  target_link_libraries(RLCareerCore PRIVATE rlcc_core "${BAKKESMOD_SDK}/lib/pluginsdk.lib" Xinput d3d11)
  set_target_properties(RLCareerCore PROPERTIES OUTPUT_NAME "RLCareerCore")
  # symbols to read a user's freeze.dmp with (build\RLCareerCore.pdb, kept with the release, never shipped); the DLL
  # names the file without its folder
  target_compile_options(RLCareerCore PRIVATE /Zi)
  target_link_options(RLCareerCore PRIVATE /DEBUG /OPT:REF /OPT:ICF /PDBALTPATH:RLCareerCore.pdb)
  # the in-game menu without the game: pictures of gamemenu::draw (tools/menu_preview.cpp)
  add_executable(rlcc_menu_preview tools/menu_preview.cpp src/gamemenu_draw.cpp src/panels_draw.cpp
    ${IMGUI_DIR}/imgui.cpp ${IMGUI_DIR}/imgui_draw.cpp ${IMGUI_DIR}/imgui_widgets.cpp ${IMGUI_DIR}/imgui_impl_dx11.cpp)
  target_include_directories(rlcc_menu_preview PRIVATE src "${IMGUI_DIR}")
  target_link_libraries(rlcc_menu_preview PRIVATE rlcc_core d3d11 d3dcompiler windowscodecs ole32)
  set_source_files_properties(${IMGUI_DIR}/imgui_impl_dx11.cpp PROPERTIES COMPILE_OPTIONS "/W0")
  # the mechanics training without the game: pictures of mech_draw (tools/mech_preview.cpp)
  add_executable(rlcc_mech_preview tools/mech_preview.cpp src/mech_draw.cpp
    ${IMGUI_DIR}/imgui.cpp ${IMGUI_DIR}/imgui_draw.cpp ${IMGUI_DIR}/imgui_widgets.cpp ${IMGUI_DIR}/imgui_impl_dx11.cpp)
  target_include_directories(rlcc_mech_preview PRIVATE src "${IMGUI_DIR}")
  target_link_libraries(rlcc_mech_preview PRIVATE rlcc_core d3d11 d3dcompiler windowscodecs ole32)
  # moving decals beside the game, on every graphics card of this PC (tools/anim_bench.cpp)
  add_executable(rlcc_anim_bench tools/anim_bench.cpp src/anim_gpu.cpp)
  target_include_directories(rlcc_anim_bench PRIVATE src test "${CMAKE_CURRENT_BINARY_DIR}/generated")
  target_link_libraries(rlcc_anim_bench PRIVATE rlcc_core d3d11 dxgi)
  # BoostHub's goal explosion beside the game (tools/goalfx_bench.cpp)
  add_executable(rlcc_goalfx_bench tools/goalfx_bench.cpp src/goalfx_gpu.cpp src/stage.cpp)
  target_include_directories(rlcc_goalfx_bench PRIVATE src)
  target_link_libraries(rlcc_goalfx_bench PRIVATE d3d11 dxgi d3dcompiler gdi32)
  # ImGui's own warnings are not ours to fix
  set_source_files_properties(${IMGUI_DIR}/imgui.cpp ${IMGUI_DIR}/imgui_draw.cpp ${IMGUI_DIR}/imgui_widgets.cpp PROPERTIES COMPILE_OPTIONS "/W0")
endif()

include(montage/montage.cmake)
