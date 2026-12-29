# MapConductor 構造統一の計画（parity）

2026-12-19 にユーザーと合意。数セッションにまたがるので、ここを正とする。進めたら「進捗」を更新する。

## 目的

android-sdk / ios-sdk / flutter-sdk / JS（js-sdk-core + React / Vue / Astro）を、**同じ層・同じ部品名・同じ置き場所・
同じ挙動**にする。プロジェクトはユーザー 1 人で保守しているので、1 か所を読めば他も読めることを局所的な最適化より
優先する。

過去にも Android に足並みを揃える作業を何度かしたが、そのたびにまたずれた。**揃える作業より先に、ずれたら機械的に
落ちる仕組みを置く**。この計画の段 0 はそのため。

## 決めたこと（2026-12-19）

1. **基準は Android の層構造**。
   ```
   core（UI 非依存）    state・コレクタ・オーバーレイ・追加進捗・attribution 解決・穴の統合・
                       吹き出し配置の計算・アニメ計算・MapViewScope・MapViewBinder（新設）
   UI 層               Compose / SwiftUI / React / Vue / Astro / Flutter widget（部品と描画だけ）
   provider driver     *-for-* のコントローラ（UI 非依存）
   provider View       各 UI 層向けの薄い包み（MapViewBinder を呼ぶだけ）
   ```
2. **MapViewBinder を core に新設**。Android の MapViewBase から UI に関係しない接続（コントローラの接続、
   カメラ → state、オーバーレイの描画購読、更新ハンドラ hasX/updateX、UI 設定、カメラ制限、
   MarkerRenderingSupport の登録、map loaded）を抜き出す。全プラットフォームの全 provider View がこれを呼ぶ。
3. **一括オーバーレイの同一 id は「最初のオブジェクトを残して新しい値を写す」に統一**（JS の
   OwnedOverlays + syncXxxState）。Android / iOS の「差し替え」、Flutter の「最後が勝つ」を改める。
   アプリから見える挙動の変更（後から渡したオブジェクトへの変更は地図に届かない。値は届く）。
4. **公開 API の変更を受け入れる**: iOS の MapConductorCore を UI 非依存部分と SwiftUI 層に分ける（旧 import は
   再公開で当面通す）、react-for-* / vue-for-* / astro-for-* の View を Binder 呼び出しに薄くする
   （react-for-* の凍結はこの作業に限り解除）。
5. **順番**: 段 0（門番）→ 段 1 Android → 段 2 JS → 段 3 iOS → 段 4 Flutter。

## ずれを止める仕組み（段 0）

このリポジトリ（parity）を各 SDK リポジトリに submodule `parity/` として入れ、各 CI から使う。

1. **manifest（構造の正本）** `manifest/*.json`
   - 部品ごとに正式名・層・各プラットフォームでの名前と置き場所（ファイル）を書く。
   - 言語の都合の差（Dart の snake_case ファイル名、Swift の型名衝突回避など）は `alias` と `reason` で明示した
     ものだけ許す。
   - 未対応は `status: "pending"` + `until`（期限）+ `note`。期限切れの pending は失敗扱い。
2. **vectors（挙動の正本）** `vectors/*.json`
   - 純粋な計算（一括オーバーレイの差分と同期、追加進捗の時系列、吹き出し配置、attribution 解決、穴の統合、
     カメラ制限の解決など）を入力と期待値の組で書く。
   - 各プラットフォームに小さな実行器を置き、同じ JSON を各言語のテストランナーで流す。
3. **check**（`tools/check.mjs`）: manifest を各 SDK のソースと突き合わせ、名前・置き場所・層を確かめる。
   公開 API の書き出し（Android apiDump / iOS api-surface / JS api-surface）も読み、manifest に無い公開型が
   増えたら警告する（増やすなら manifest に書くか、内部にする）。
4. **手順**: core / UI 層の部品を変えるときは「manifest と vectors を先に直す → Android → 他」。
   追いつくまでの間は pending と期限で表に見える。

## 段

- [ ] 0. 門番
  - [x] 0a. 4 プラットフォームの公開型を突き合わせる抽出器（`tools/extract.mjs`、`tools/matrix.mjs`）。
        基準値（2026-12-19）: 型名 618、4 プラットフォームすべてにある 74、JS のみ 154、Flutter のみ 130、
        iOS のみ 82、Android のみ 3（Flutter が Android をファイル単位で移植しているため）。粗い数字
        （Flutter は内部型も数える、名前違いの同一物を別に数える）。
  - [x] 0b. manifest v0（2026-12-19）: `manifest/overlay-pipeline.json`、オーバーレイの処理の流れ 23 部品。
        `tools/check.mjs` が ok の部品について「ファイルがある・その名前が宣言されている・core 層にある」を確かめ、
        崩れたら exit 1（ファイル消失・層違い・名前違いの 3 種を意図的に壊して検出を確認済み）。`--table` で表。
        到達度（ok / 23）: Android 12・iOS 10・JS 11・Flutter 12。`tools/locate.mjs Name` で宣言の場所を探せる。
  - [ ] 0c. vectors v0: OwnedOverlays + syncXxxState、AddProgressTracker、吹き出し配置、attribution 解決。
        実行器を 4 言語分。
        - [x] attribution（7 ケース、`vectors/attribution.json`）。4 プラットフォームで同じ結果（2026-12-19）:
              Android 7 通過（手元 gradle）、iOS 7 通過（xcodebuild、iPhone 17 Pro）、Flutter 7 通過（flutter-sdk#1 の CI）、
              JS 5 通過 + 2 pending（resolveMapAttributions が js-sdk-core に無い）。実行器の PR:
              android-sdk-core#68・ios-sdk-core#63・js-sdk-core#67（Flutter は flutter-sdk#1 に同梱）。
              見つけた構造のずれ: iOS の resolveMapAttributions だけ SwiftUI の RasterLayer を受け取る（manifest に記録）。
        - [x] OwnedOverlays（6）・AddProgressTracker（9）・infoBubbleOffset（4）の vectors（2026-12-19）。期待値は
              `tools/fill-expected.mjs` が Android の移植である JS 実装を走らせて出した（時計は 10000 ms 始まり）。
              Android 本体での照合は段 1（AddProgressTracker / 配置計算を core へ移したとき、Android の実行器で）。
              見つけた小さなずれ: JS の AddProgressTracker は lastProgressAt を 0 で始める（Android は -inf）。段 2 で直す。
        - [x] 実行器を manifest を読む形に（2026-12-19）: pending / behaviour pending の部品のケースは理由付きで飛ばし、
              ok なら必須（アダプタが無ければ失敗）。これで vectors を足しても未到達のプラットフォームは落ちず、ok に
              変わった部品から自動で必須になる。PR: js-sdk-core#68・android-sdk-core#69・ios-sdk-core#65・flutter-sdk#2。
              手元の結果（26 ケース）: Android 7 通過 / 19 保留、iOS 16 通過 / 10 保留、JS 5 通過 / 21 保留。
              **iOS の AddProgressTracker は 9 本の時系列すべてで Android 由来の期待値と一致**（iOS は既に core にあり ok）。
  - [ ] 0d. 各 SDK の CI に組み込む。2026-12-19: MapConductor/parity を public で作成。umbrella 4 つに submodule +
        `parity.yml`（manifest の検査）の PR: android-sdk#166・ios-sdk#61・react-sdk#131・flutter-sdk#1、いずれも CI 通過。
        flutter-sdk#1 は vectors の実行も含む（Flutter は core が同じリポジトリにあるため）。vuejs-sdk / astro は段 2 で。
        マージの順: umbrella の PR（parity 入り）と core の実行器 PR はどちらが先でもよい（実行器は parity が無ければ
        飛ばす）。両方入ったら umbrella で core の submodule を上げると、umbrella の CI で vectors が走り始める。
- [ ] 1. Android: MapViewBinder を core に。Longdo / MapTiler も Binder に乗せる。同一 id の扱いを「写す」へ。
       AddProgressTracker / InfoBubble 配置計算を core へ。
  - [x] 1a. AddProgressTracker を core へ（2026-12-19、android-sdk-core#70・android-sdk-compose#31）。中身は不変、
        compose には型別名を残す（RN の OverlayAddProgress が import している）。**Android 本体で add-progress の
        9 本すべて一致**（16 通過 / 10 保留）。これで 9 本は Android・iOS の両方で実行され、JS 由来の期待値と一致。
  - [x] 1b. infoBubbleOffset を core の純関数に（android-sdk-core#71・android-sdk-compose#32）。4 本一致。
  - [x] 1c. MapViewScope・InfoBubbleEntry を core へ（android-sdk-core#72・android-sdk-compose#33、
        Longdo#26・MapTiler#32）。compose には型別名を残す（アプリ・プロバイダはソース互換）。InfoBubbleEntry の
        content は JS と同じく中身を知らない値（Compose は composableContent で取り出す）。
  - [x] 1d. MapViewBinder を core に新設（2026-12-19、branch `refactor/map-view-binder`）。MapViewBase・Longdo・
        MapTiler の 3 か所を置き換えた。既にあったずれ: Longdo / MapTiler はマーカーアニメーションのホストを
        繋いでいなかった（コントローラ側が未対応なので実害は無かった）。
        RN の NativeExtensionRendering（js-sdk-react/android）も Binder に（js-sdk-react#33、markers = false。
        マーカーは RN がコントローラに直接渡す）。Binder は state を持たない形にした（RN には MapViewState が無い）。
        実機確認で見つかったずれ: react-marker-clustering / heatmap / geojson が Android 1.4.0 を固定していて、
        MapViewScope の core 移動後は NoSuchMethodError で落ちた。1.5.0 に揃えた（各 PR + react-sdk#134）。
  - [x] 1e. OwnedOverlays + syncXxxState（同一 id は「写す」、2026-12-19、branch `refactor/owned-overlays`）。
        写しは StateMutationSignal.silently の中で行い 1 件ずつは通知しない（一覧をまとめて渡し、描画側が値の
        スナップショットで比べる）。**Android で 26 本すべて実行・一致（保留 0）**。72 万の円の絞り込みも従来どおり。
- [ ] 2. JS: js-sdk-core に同じ名前・同じ形で（OwnedOverlays / syncXxxState / AddProgressTracker /
       MarkerAnimationStore / MapViewScope / infoBubbleStyles / boundsRing / 配置計算 / attribution 解決 /
       MapViewBinder）。js-sdk-react / js-sdk-vue / astro-sdk と provider View を薄くする。
  - [x] 2a. UI 非依存の部品を js-sdk-core へ（2026-12-19、js-sdk-core#69・js-sdk-react#34・js-sdk-vue#2）。
        OwnedOverlays・syncXxxState 4 つ・AddProgressTracker・MarkerAnimationStore・MapViewScope・
        infoBubbleOffset・polygonOf・resolveMapAttributions・infoBubbleStyles・boundsRing。React / Vue の
        コピーは削除、MapViewScope / InfoBubbleEntry は名前を残して core のものを継承（吹き出しの中身の型だけ
        UI 層）。**JS で 26 本すべて実行・一致（保留 0）**。AddProgressTracker の lastProgressAt を -Infinity に
        （Android と同じ）。OwnedOverlays は JS ではコレクタに直接差分を渡す（Android は Change を返して
        Compose の flow が合流する。manifest の note に記録）。
        ついでに見つかったずれ: RN の syncXxxState は onAdded を写していなかった。RN の MapViewScope だけ
        共有の mutation 経路を使っていなかった。どちらも core を使うことで解消。
        実機（Pixel 5a、RN release）で見つかった既存の問題: US Antenna Horizons（72 万円）で AT&T を外して
        戻すとアプリが終わる（ShapeTileSet の OOM か前面での強制終了）。develop でも同じ。段 2 とは別に扱う。
        astro-sdk は MapConductor/astro-sdk（private、2026-12-19 作成）で 2b と一緒に。
  - [x] 2b. MapViewBinder を js-sdk-core に（2026-12-19、js-sdk-core#70）。react-for-* 15 本・vue-for-* 15 本・
        astro-sdk の MapViewElement・RN の NativeMapViewHost が各自の約 35 行（描画購読・hasX/updateX・
        アニメーションのホスト）をやめて bindOverlays / unbindOverlays を呼ぶ。destroy は持たない（JS では
        provider がコントローラを持って壊す）。Compose の再構成の代わりに onMarkerUpdated / onRasterLayerUpdated。
        見つかったずれ: Astro の sync だけ中心・点列を値で比べていた → core をそれに揃えた（同じ値で作り直した
        一覧は描き直さない）。Astro にも 2a（core の部品へ置き換え）を適用。
        既存の問題（develop でも同じ）: React の ArcGIS 3D の複数吹き出しで Scheduler 例外、Cesium のラスターで 404。
- [x] 3. iOS: MapConductorCore を分ける。各 *MapHost の接続を Binder へ。スコープを通すオーバーレイの種類を
       全 provider で揃える（いま MapLibre はマーカーと地表画像を通していない）。
       iOS は SwiftUI がカメラのフレームごとに MapViewContent（値）を組み直し、各 MapHost の updateContent が
       種類ごとの全件をコレクタへ渡す。Android / JS の「コンポーネントが自分の分をコレクタへ足す」とは前提が
       違うので、同じ部品を同じ名前で置いたうえで、つなぎ方だけ iOS の形にする。
  - [x] 3a. UI 非依存の部品を core へ（2026-12-20、ios-sdk-core#66）。OwnedOverlays・syncXxxState 4 つ・
        infoBubbleOffset（InfoBubbleOverlayCoordinator が呼ぶ）・polygonOf・MarkerIconExtent
        （MarkerHitTest.extentRatio から）。resolveMapAttributions は RasterLayerState を受け取る
        （SwiftUI の RasterLayer 版は deprecated で残す）。すべて @_spi(MapConductorDriver)。
        **iOS で 26 本すべて実行・一致（保留 0）**、core のテスト 610 本通過。
        写しは StateMutationSignal.silently の中で行い、値が同じフィールドは書かない（iOS の円は書いただけで
        revision が進み描き直しになるため）。同じ配列（SwiftUI が毎フレーム返す）は走査しない。
        OwnedOverlays はまだ content の経路に入っていない（3c で Binder と一緒に）。
  - [x] 3b. MapConductorCore を UI 非依存部分と SwiftUI 層に分ける（2026-12-20、ios-sdk-core#67）。
        **MapConductorFoundation**（UI 非依存、名前は仮）・**MapConductorSwiftUI**（DSL・MapViewContent・MapViewBase・
        吹き出しのビューとコーディネータ・MapAttributionOverlay・MapViewStyleApplier）・**MapConductorCore**
        （2 つを `@_spi(MapConductorDriver) @_exported import` で再公開するだけ）。ユーザーの選択で旧 import は
        全部そのまま通す（サンプル 213 ファイル・拡張・RN はソース変更なし）。MapViewCoordinatorBase は UIKit だけ
        なので Foundation 側。両モジュールで共有する内部（AddProgressRequest など）は `package`。
        CocoaPods（RN）は 1 つの MapConductorCore モジュールとして両方をコンパイルする（-package-name を指定）。
        公開 API は分割前と宣言が完全に一致（モジュール名の接頭辞を除く）。manifest の iOS のパスは
        `Sources/MapConductorFoundation/`、check は MapConductorSwiftUI を UI 層として扱う。
        確認: core 610 本・parity 26 本、全 provider / 拡張のスキームとサンプルアプリ全体が無変更でビルド、
        iPad Pro 11" の UI テストで CameraRestriction 13/13 ほか 24 本通過。落ちた 18 本（MapKit / MapLibre の
        吹き出し、Google / MapKit / MapLibre / MapTiler / Longdo のタップ）は develop の core でも同じ 18 本が
        落ちる既存の問題（未調査）。
        残り: provider と拡張の API ベースライン（`MapConductorCore::X` が `MapConductorFoundation::X` に変わる機械的な差分、
        CI は core と icons しか見ない）は 3c で各 provider を触るときに一緒に録り直す。InfoBubbleEntry は 3c へ。
  - [x] 3c. MapViewBinder を core に（2026-12-20、ios-sdk-core#68 + ios-for-* 12 本の PR）。
        `MapViewBinder.bindOverlays(markers:circles:...)` が種類ごとのコントローラを `OverlaySink` で受け取る
        （nil = その種類はホストが自分で描く）。SwiftUI 層の `binder.apply(content)` が全種類を OwnedOverlays に
        通してからコレクタへ渡す。**同一 id は「写す」になった（決めたこと 3）。** 黙って写した値は
        `OverlayCollector.resend()` で一覧ごと渡し直す（同じオブジェクトなのでコレクタは変化に気づかない）。
        MapOverlayScope は MapViewScope に改名（旧名は deprecated の別名）。12 のホストは自前の scope +
        bindOverlayCollector + 種類ごとの sync をやめて Binder を呼ぶ。RN の iOS は各ホストの updateContent を
        呼ぶだけなので変更なし。
        既にあったずれ: HERE だけシーン再読み込みでコレクタを空にしていた（そのまま scope.clear に）、
        テンプレートは @_spi 無しで import していた。
        確認: core 614 本（Binder 4 本を追加）・parity 26 本、全 provider がビルド、iPad の UI テスト 59 本が
        3b と 1 本ずつ同じ結果（39 通過・2 スキップ、落ちる 18 本は develop と同じ）。
        provider と拡張の API ベースラインを録り直した（モジュール名の接頭辞だけ。geojson / kml は古い
        コンパイラの表記 `Swift.Int` も）。
        テンプレートの PR は単体 CI が赤になる: 単体ビルドは GitHub の core 1.5.0 を引き、MapViewBinder が
        まだ無い。core のリリース後に通る（マージはユーザー判断）。
  - [x] 3d. マーカー・地表画像・吹き出し・マーカーアニメーションも Binder に（2026-12-20、ios-sdk-core#69 +
        ios-for-* 12 本の PR）。全ホストで全種類がコレクタを通る（各自の syncMarkers / syncGroundImages と
        マーカーごとの購読は削除）。MapViewScope が吹き出し（`infoBubbles`、InfoBubbleEntry）・実行中の
        マーカーアニメーション（`markerAnimations`、MarkerAnimationStore）・タイル設定を持つ。ホストは画面に
        出す部品（InfoBubbleOverlayCoordinator / MarkerAnimationOverlayCoordinator、投影が要る）を作って
        Binder に渡すだけ。マーカーがその場で変わると Binder が吹き出しを追従させる（js の onMarkerUpdated）。
        **iOS は 23 部品中 22 が ok**。MapOverlayRegistry は iOS では 1 種類 1 描画先なので要らない（pending のまま）。
        Longdo の DOM マーカーは一覧だけコレクタから受け取り、その場の変更は自前の購読で拾う。
        ArcGIS 3D はクラスタリング接続中に通常のマーカーを空にする挙動を sink に残した。
        既にあったずれ: Mapbox だけ吹き出しのコードを独自に持っていて core とずれていた（投影の可否を見ない、
        配置前に原点に出る）→ core のコーディネータに置き換え。HERE のシーン再読み込み後は同じマーカー一覧が
        門番に弾かれて描き直されていなかったと思われる → `forgetHandedContent()`。テンプレートは unbind で
        Binder を放していなかった（3c の記述は誤りで、ここで入れた）。
        確認: core 618 本・provider テスト（MapLibre 26・MapTiler 12・Mapbox 10・テンプレート 11）・parity、
        全 provider がビルド、iPad の UI テスト 68 本（3c と共通の 57 本は 1 本ずつ同じ結果。追加した吹き出し・
        Longdo のドラッグ・スタイル再読み込みの 11 本はすべて通過。落ちる 18 本は develop と同じ）。
- [ ] 4. Flutter: 同じ構造で欠けを埋める（追加進捗、attribution 表示、吹き出し配置を SDK へ、同一 id の扱い）。
       Flutter も iOS と同じく、地図ビューが再構築のたびに content を走らせて種類ごとの全件を渡す。
       調べて分かったこと（2026-12-20）: provider の地図ビュー（MapLibre / Google）は全件をコントローラの
       compositionXxx へ直接渡していて、コレクタ・MarkerOverlay などの Android 移植は使われていない。
       そのため state を書き換えても地図に届かない（examples-app は controller.updateMarker を手で呼んでいる）。
  - [x] 4a. UI 非依存の部品を core へ（2026-12-20、flutter-sdk#3）。OwnedOverlays・syncXxxState 4 つ・
        AddProgressTracker・infoBubbleOffset・InfoBubbleEntry。置き場所は Android のファイル対応どおり
        （`lib/src/owned_overlays.dart`、`lib/src/add_progress.dart`、`lib/src/info/`）。写しは
        StateMutationSignal.silently の中で（Android と同じ）。**Flutter で 26 本すべて実行・一致（保留 0）**。
        これで vectors は 4 プラットフォームすべてで全件実行。core のテスト 475 本通過。
        まだどの経路にも入っていない（4b で）。
  - [x] 4b. MapViewScope をコレクタを持つ形に、MapViewBinder を core に（2026-12-20、flutter-sdk#4、#3 の上）。
        MapViewScope は Android と同じく種類ごとのコレクタ + buildRegistry を持ち、content の受け手
        （scope.marker(...)）も兼ねる（Compose の MapViewScope と同じ）。provider の MapLibreMapViewScope /
        GoogleMapViewScope はその空の派生。`MapViewBinder.applyContent` が content を走らせ、マーカー・円・
        線・多角形を OwnedOverlays に通してコレクタへ（iOS の apply(content)）。bindOverlays は Android と同じく
        registry の各オーバーレイを描き、その場の変更を updateXxx へ送る。**state を書き換えると地図に届く
        （以前は届かず、アプリが updateMarker を呼んでいた）。同一 id は「写す」。** クラスタのグループの
        マーカーも OwnedOverlays に。Flutter は 23 部品中 22 が ok（MarkerAnimationStore は 4c）。
        Dart で足したもの: StateMutationSignal.silently が「何か書いたか」を返し、OwnedOverlaysChange.copied に
        値が変わった state を入れる。Flutter の content は再構築のたびに同じ値の新しいオブジェクトを作るので、
        写しただけで渡し直すとクラスタが再クラスタ → デバッグ用の外周 → 再構築と回り続けた（単体テストで発見）。
        Binder の描画の条件（どれも実機で見つかった）: 一度も content が走っていない間は描かない（content を
        使わずコントローラへ直接渡すページのマーカーを、空の描画が消していた。Google の catalog 9 ページ）。
        繋ぎ直しで最後に描いた値は描き直さない（スタイル再読み込みでコントローラが戻したものを消していた）。
        applyContent は描き終わるまで待つ（onMapReady の時点で content が地図にある、以前と同じ）。
        確認: core 487 本・MapLibre 21・Google 17・クラスタリング 15、analyze 問題なし。実機（Lenovo TB520FU）で
        examples-app の catalog が MapLibre・Google とも 44/44（main と同じ）、MapLibre の example の統合テスト
        2 本（既存のスタイル再読み込み + 追加した「書き換えた state が地図に届く・同一 id は写す」）が通過。
        examples-app の多くのページは content を使わずコントローラを直接呼ぶ形のまま（手で updateMarker を
        呼んでいる箇所も、そのページではまだ要る）。
  - [x] 4c. UI 層 `flatter-sdk-widgets` を新設し、吹き出し・attribution の表示・マーカーアニメーションを
        SDK へ（2026-12-20、flutter-sdk#5、#4 の上）。android-sdk-compose に当たるパッケージで、check の
        層判定も `flatter-sdk-widgets/` を ui とする。置いたもの: `InfoBubble`（MapLibre から移動）・
        `scope.infoBubble(marker: / position:)` と `infoBubbleCustom`（Android の InfoBubble / InfoBubbleCustom）・
        `InfoBubbleLayer`（マーカーに合わせて置く。位置は core の infoBubbleOffset）・`MapAttributionOverlay`
        （右下の帯。HTML はタグを外した文字）・`MarkerAnimationLayer`（描くだけ）。core には
        `MarkerAnimationStore`（MapViewScope.markerAnimations、Binder の既定のアニメーション先。同じマーカーの
        新しいアニメーションは古いものを終えてから、iOS と同じ）と `InfoBubbleHost`（iOS と同じ 4 メソッド）。
        Binder は content の吹き出しを host に渡し、マーカーがその場で動いたら位置を直させる（iOS の
        followedByBubbles）。カメラが動いたら地図ビューが updateAllLayouts。各 provider に同じファイルとして
        2 つあった MarkerAnimationLayer は 1 つに。**Flutter は 23 部品すべて ok**。
        Binder の描画の条件を 4b から変えた: 「content が一度も走っていない間は描かない」→「content が一度も
        宣言していない種類は描かない」。マーカーをコントローラへ直接渡すページ（データ系・図形のクリック）が
        吹き出しだけを content で宣言すると、空のマーカー一覧がページのマーカーを消すため。一度宣言した種類は
        content が持つ（宣言しなくなれば消える）。
        examples-app の吹き出しはすべて SDK のものに（ピン・図形のクリック・データの詳細・店舗地図・郵便局
        クラスタ）。自前の画面座標計算（`_BubbleLayout`）は削除。吹き出しは次の content の実行で出入りする
        ので、選んでから表示まで 35〜63 ms（2〜4 フレーム、実機）。以前は setState と同じフレームだった。
        確認: core 495 本・widgets 5・MapLibre 20・Google 17・クラスタリング 15、analyze 問題なし。実機
        （Lenovo TB520FU）で examples-app の catalog が MapLibre・Google とも 44/44、MapLibre の example の
        統合テスト 3 本（追加:「吹き出しはその場で動いたマーカーとカメラに付いていく」）が通過。
        UI 層の部品は段 5 で manifest に足した。
  - [x] 4d. 追加進捗（onAddStart / onAddProgress / onAddEnd）を Flutter の content に。AddProgressTracker は
        core にあるがどの経路にも入っていない。iOS の AddProgressHost（content の一括オーバーレイごとに
        tracker を持つ）と同じ形で Binder から。
        → `scope.markers / circles / polylines / polygons / rectangles(states, onAddStart:, onAddProgress:,
        onAddEnd:, progressKey:)`（Android の `Markers(states, onAddStart = …)` と同じ引数）。core に
        `AddProgressHost`（iOS と同じ役割）を置き、scope が持つ。Binder は content の実行ごとに、宣言を
        地図へ渡す側のオブジェクト（同一 id は最初のもの）に置き換えてから host に渡し、そのあとで
        コレクタへ渡す。地図が描画中のタイルは bind の間だけ見る。コレクションの区別は種類ごとの宣言順
        （iOS は書いた行、Android は composition の位置）で、順が変わるなら `progressKey`。
        Flutter の content は再構築のたびに走るので、同じオブジェクトで値の写しも無い実行は渡しとみなさない
        （Android は一覧が変わったときだけ LaunchedEffect が走るのと同じ結果）。
        クラスタグループの中の `markers` も Android と同じく受け付ける（onAddEnd が来なかった欠けは段 5 で直した）。
        確認: core 499 本（Binder の追加進捗 4 本を追加）・widgets 5・MapLibre 20・Google 17・クラスタリング 15、
        analyze 問題なし。実機（Lenovo TB520FU）で MapLibre の example の統合テスト 4 本（追加: 円 300 と
        マーカー 30 の start/end、同じ値の再構築では何も呼ばない、増えた分だけ数える）と、examples-app の
        catalog が MapLibre・Google とも 44/44。
  - [x] 5. 残りの片付け（2026-12-21）。
        - **manifest に UI 層の部品を足した**（`manifest/ui-layer.json`、layer ui）: InfoBubble・InfoBubbleCustom・
          DrawInfoBubble・InfoBubbleOverlay・MapAttributionOverlay・MarkerAnimationOverlayLayer。名前は Android の
          もので、各 UI の流儀で名前が違うところは `name` に書く（iOS の DefaultInfoBubbleView・
          InfoBubbleOverlayCoordinator、Flutter の infoBubble・InfoBubbleLayer など）。check は Flutter の
          `flatter-sdk-widgets/lib` と JS の `.tsx` も読む。
        - iOS の `MarkerAnimationOverlayCoordinator`（UIKit で描くアニメーションの層）が UI 非依存の
          MapConductorFoundation にあったので MapConductorSwiftUI へ移した（ios-sdk-core#70）。Entry と Host は
          Foundation の `MarkerAnimationOverlay.swift`（Android・JS と同じファイル名）。`import MapConductorCore`
          は変わらず全部を持ってくる。
        - Android に `MarkerAnimationStore` を core に置いた（android-sdk-core#78、段 1 から pending だった）。
          同じマーカーの新しいアニメーションは古いものを終えてから・遅れて終わった古いものは新しいものを
          消さない（iOS・Flutter と同じ）。`markerAnimationFlow` は非推奨で残し、compose が store を読むように
          なったら外す。**manifest は Android 29/29・iOS 28/29（MapOverlayRegistry は意図した pending）・
          JS 29/29・Flutter 29/29**。
        - **クラスタグループの中の一括マーカーに onAddEnd が来なかった欠けを直した**（Android・JS・Flutter）。
          `StrategyMarkerController.add` が、ストラテジが受け取った時点で前回から増えた state を「地図に載った」
          として報告する（onAdded と OverlayAddedListeners）。クラスタに入ったマーカーは自分の entity を
          持たず、JS の「onAdd 直後に entity があるもの」も描画が後回しなので拾えていなかった。
          android-sdk-core#77・js-sdk-core#71・flutter-sdk#8。iOS も同じに（2026-12-22、ios-sdk-core#73・ios-marker-clustering#14・ios-sdk#69）: `MarkerClusterGroup` が content の追加進捗の宣言を捨てていたのと、`StrategyMarkerController` が entity のあるものしか報告しなかったのの 2 つ。シミュレータ（MapLibre、郵便局 24,526 件）で修正前は何も来ず、修正後は `start 24526` → `end 24526`。
          確認: Flutter の実機統合テスト（クラスタグループ内 400 件、MapLibre）が修正前は `start 400` で止まり、
          修正後は `end 400` まで通る。
        - JS の MarkerAnimationStore も同じ規則に（js-sdk-core#72）。各開始に `serial` を振り、React / Vue / Astro の
          層は id と serial で描き直す（js-sdk-react#36・js-sdk-vue#3・astro-sdk#2）。
        - **iOS の UI テスト 18 本の既存失敗を解消**。原因は 2 つ: (1) MapKit / MapLibre / MapTiler / Mapbox / Mappls は
          吹き出しのコンテナを地図ビューの中に置いていて、地図ビューが自分の要素しかアクセシビリティに出さないため
          吹き出しが VoiceOver にも UI テストにも見えなかった → core の `MapHostView`（地図と吹き出しを兄弟に並べる、
          Google・TomTom が既にしていた形）を返すように（ios-sdk-core#71 + 各 provider）。(2) サンプルのページから
          テストが読む識別子が抜けていた（ios-sdk#66）。iPad Pro 11" で 78 本中失敗 0（Longdo の意図したスキップ 2）。

## 調査結果（2026-12-19）

| 役割 | Android | JS | iOS | Flutter |
|---|---|---|---|---|
| UI 非依存の core | android-sdk-core | js-sdk-core | MapConductorCore に SwiftUI が混在（10 ファイル） | Android core の Dart 移植 |
| UI 層 | android-sdk-compose 1 つ | React / Vue / Astro で 3 重 | core に同居 | 一部。吹き出し配置は example 側 |
| 地図との接続 | MapViewBase 1 か所（Longdo / MapTiler は自前） | 15 provider × 3 系統の View | 各 *MapHost（490〜990 行） | provider 2 つで別々 |
| 追加進捗 | compose 層 | UI 層に 3 重 | core | 無い（→ 4d で core の AddProgressHost） |
| attribution の表示 | あり | 3 重 | あり | 規則の解決だけ |
| 同一 id | 差し替え | 最初を残して写す | 差し替え | 最後が勝つ |
