# Phòng chiếu 3D của NexCinema

## Chọn ghế

Trong bước chọn ghế, chuyển sang **3D**. Chạm một lần để chọn hoặc bỏ ghế. Trên máy tính, trỏ chuột vào ghế để xem trước. Trên màn hình cảm ứng, nhấn giữ một vị trí để vào tầm nhìn của ghế mà không thay đổi lựa chọn. Kéo để xoay, chụm hai ngón để điều chỉnh độ phóng đại.

Bấm **Xem từ …** để ngồi thử. Dùng mũi tên hoặc danh sách ghế để so sánh góc nhìn. Nút **Chọn** hoặc **Bỏ** thao tác trên đúng đơn vị đặt vé. Hai vị trí của ghế đôi có góc nhìn riêng và dùng chung một lần chọn, một mức giá. Nút khán giả hiển thị người ngồi giả định ở các hàng phía trước. Các hình này không phản ánh số vé bán ra.

Dùng Tab để vào bản đồ, phím mũi tên để di chuyển, phím cách để chọn và Enter để xem từ ghế. Escape quay về sơ đồ. Khi thiết bị không có WebGL 2 hoặc mất ngữ cảnh đồ họa, trang chuyển về sơ đồ 2D và giữ các lựa chọn còn hiệu lực.

## Dữ liệu và giới hạn

- Sơ đồ hàng, số cột, lối đi, ghế đôi, trạng thái và giá lấy từ cùng dữ liệu với giao diện 2D. Phòng có lối đi ngang vẫn giữ chỉ số vật lý của các hàng tiếp theo.
- Kích thước ghế, độ dốc sàn, độ cao mắt và kích thước màn chiếu là ước lượng. Để hiệu chỉnh các thông số này, xem `src/utils/seatMap3DHelper.js`. Góc màn chiếu là góc ngang giữa hai cạnh. Độ lệch tâm đo từ hướng thẳng về trước đến giữa màn hình.
- Trước khi video sẵn sàng, màn hình dùng ảnh phim hoặc tranh phong cảnh tạo cục bộ. Tại trang mẫu có thể chọn Quỹ đạo, phong cảnh, ảnh phim Mai hoặc màn trắng.
- Trang đặt vé chỉ nạp Three.js và mô hình khi vào 3D. Bộ dựng giữ nguyên canvas khi nhận thay đổi trạng thái và giá. Các ghế dùng lại hình học thông qua `InstancedMesh`. Đổi phòng hoặc thay đổi cấu trúc vật lý sẽ dựng lại cảnh.

## Chiếu trailer theo suất

Đi tới **Chọn ghế → 3D**. Rạp lấy đúng nguồn của phim thuộc suất hiện tại và tự phát trailer có tiếng khi màn chiếu hiện trong vùng nhìn. Dùng nút loa và nút phát hoặc tạm dừng cạnh bóng đèn. Rê chuột trong phòng hoặc chạm biểu tượng đồng hồ **Tua video** để mở thanh tua. Chạm hoặc kéo đến thời điểm muốn xem. Khi thanh tua có tiêu điểm, nhấn **5** để đến giữa phim hoặc **←** và **→** để lùi và tiến 5 giây. Mở Nex AI sẽ tạm dừng trailer ở trang đặt vé. Chọn ghế hoặc di chuyển giữa hai nửa ghế đôi giữ nguyên thời điểm phát. Đổi suất, đổi phòng, chuyển về 2D hoặc rời trang sẽ giải phóng trình phát. Camera, lựa chọn ghế và giá vé hoạt động độc lập với việc phát video.

| Nguồn | Hành vi |
|---|---|
| `Phim.Trailer3D` | URL trực tiếp tới MP4 hoặc WebM. Video chạy trên màn chiếu cong. |
| `/trailers/nex-orbit.mp4` | URL dành riêng cho phim mẫu **Quỹ đạo**. Nếu phim có trailer YouTube, rạp ưu tiên trailer. |
| Chỉ có `Phim.Trailer` là URL YouTube | Trình phát YouTube chính thức nằm trên màn chiếu 3D. Chọn **Đổi trình phát** để thử tên miền nhúng còn lại nếu mạng chặn tên miền mặc định. |
| Không có video | Phim mẫu **Quỹ đạo** dài 12 giây, không âm thanh, phát lặp. Đây là hoạt cảnh tự dựng dành cho bản xem thử. |
| Mạng lỗi, sai định dạng, thiếu CORS | Giữ hình tĩnh hoặc khung hình cuối, hiện nút **Thử lại**. Việc chọn ghế không bị chặn. |
| Trình duyệt chặn tự phát có tiếng | Rạp thử lại một lần ở chế độ tắt tiếng. Dùng nút loa để bật tiếng. Nếu trình duyệt vẫn chặn, bấm nút phát. |

Chọn **Tắt đèn rạp** để tắt đèn tường và trần, giảm ánh hắt lên ghế, đồng thời làm tối trang chọn ghế. Đèn bậc thang và biển thoát hiểm vẫn sáng nhẹ. Độ sáng của màn chiếu giữ nguyên. Chọn **Bật đèn rạp** để khôi phục ánh sáng. Với MP4 hoặc WebM, nút máy chiếu điều khiển ánh sáng hắt theo từng khung hình. Với YouTube, ánh sáng phòng dựa trên ảnh phim. Khi gọi Nex AI, trailer khởi động ở chế độ tắt tiếng. Trình phát không gửi video hay âm thanh vào cuộc gọi và không cần thêm công cụ cho Nex AI.

### Nhập MP4 và chuyển máy

Sau khi chuẩn bị danh mục, chạy `npm run trailers:missing` ở backend trước khi build giao diện. Máy mới không cần chép thủ công MP4 nếu có thể truy cập nguồn được phép sử dụng. Lệnh ghép file đã có, nhập các trailer còn thiếu, kiểm tra âm thanh và giữ nguyên URL tùy chỉnh. Máy chủ web cần phục vụ `/trailers/` với hỗ trợ HTTP Range.

Kiểm tra ngay trên tên miền deploy bằng một tệp MP4 đã có:

```sh
curl --range 0-0 --max-filesize 1 --max-time 5 -sS -D - -o /dev/null "$SITE_URL/trailers/<ten-file>.mp4"
```

Web phải trả `206 Partial Content` và `Content-Range: bytes 0-0/...`. Nếu trả `200 OK`, trình phát có thể chỉ tua trong đoạn đã tải. Với Nginx, cho `/trailers/` đi tới tệp tĩnh trong thư mục `dist` trước tuyến SPA:

```nginx
location ^~ /trailers/ {
    root /srv/nexcinema/NexCinema-FE/dist;
    try_files $uri =404;
}
```

Dùng đường dẫn `dist` trên máy deploy. Nếu có reverse proxy, giữ header `Range` từ trình duyệt và phản hồi `206` từ máy chủ tệp.

Trong repo backend, chạy `npm run trailers -- init`, điền nguồn video được phép dùng vào `storage/trailer-sources.json`, rồi chạy `npm run trailers -- import`. Script dùng FFmpeg và ghi MP4 vào `public/trailers/` của giao diện khi hai repo nằm cạnh nhau. Tệp phim không nằm trong Git. Đưa thư mục này lên máy chủ trước khi build hoặc gắn nó tại `/trailers/` của máy chủ tĩnh. Giữ lại `nex-orbit.mp4` cho bản mẫu.

Khi chuyển máy, chép cả thư mục và chạy `npm run trailers -- sync` ở backend để ghép lại theo mã video. Nếu chưa chép xong, rạp có thể phát đường dẫn YouTube gốc khi tải MP4 thất bại.

### Cấu hình phim thật

1. Chạy migration `20261227154000_add_auditorium_trailer` của backend trước khi khởi động API mới. Cột mới cho phép NULL. Giữ nguyên dữ liệu khi nâng cấp.
2. Nhập **Trailer YouTube** trong **Quản trị → Phim → Cập nhật phim**. Để trống **Trailer trên màn chiếu 3D** để dùng YouTube. Nếu có tệp được phép trình chiếu, nhập đường dẫn dạng `/trailers/ten-phim.mp4` hoặc URL CDN HTTPS vào trường này. Máy chủ API không tải hay chuyển mã video.
3. Với CDN, cho phép origin của giao diện qua [CORS](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS) và thêm chính xác origin CDN vào [media-src](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/media-src) của trang. Kiểm tra cả phản hồi 200 và 206. Dùng đúng MIME, hỗ trợ [HTTP Range](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Range_requests) và ưu tiên MP4 H.264 SDR, `yuv420p`, metadata ở đầu tệp (`faststart`). Máy chủ tĩnh phải phục vụ cả `.glb` và `.mp4` trong thư mục assets của bản build.
4. Mở lại một suất, xác nhận thanh điều khiển ghi **Trailer**. Để xóa nguồn, xóa nội dung ô và lưu. Nếu link cũ trong `Trailer` là file trực tiếp, trình phát vẫn nhận được nguồn này.

### Luồng dữ liệu và ánh sáng

```text
Phim → GET /api/v1/suat-chieu/:id/ghe → SeatMap3D
                                             ├─ YouTube → YouTubeProjection → iframe theo góc camera
                                             └─ video trực tiếp hoặc mẫu → VideoTexture
                                                                            ├─ màn cong
                                                                            └─ GPU 8 × 4 → ghế, sàn, tường, viền khán giả
```

- Phản hồi sơ đồ có quyền ưu tiên. Khi API cũ thiếu trường, chỉ lấy từ danh mục nếu cùng mã phim. Giá trị NULL rõ ràng không được thay bằng dữ liệu cũ. Không tra theo tên phim hay yêu cầu Nex AI tìm video.
- `AuditoriumFilm` quản lý một thẻ video cho mỗi nguồn. Nó tạm dừng khi rạp ngoài vùng nhìn hoặc tab bị ẩn. Nếu người xem đã chủ động dừng, quay lại tab sẽ giữ trạng thái dừng. Sau 15 giây chờ tải liên tục, người dùng có thể thử lại. Xem [hướng dẫn phát tự động](https://developer.mozilla.org/en-US/docs/Web/Media/Guides/Autoplay).
- `videoProjection.js` đưa một [VideoTexture](https://threejs.org/docs/pages/VideoTexture.html) vào cả hai lượt vẽ. [requestVideoFrameCallback](https://developer.mozilla.org/en-US/docs/Web/API/HTMLVideoElement/requestVideoFrameCallback) báo khung mới ngay cả khi camera đứng yên. Trình duyệt cũ dùng đồng hồ của video khi đang phát. Khung hình được giữ đúng tỉ lệ. Các dải đen không phát sáng.
- Shader lấy 16 mẫu trong mỗi ô trên lưới 8 × 4. Tính trung bình màu tuyến tính trên GPU, dùng hai [render target](https://threejs.org/docs/pages/RenderTarget.html) luân phiên và làm mượt theo thời gian phim với hằng số 85 ms. Tua hoặc đổi nguồn đặt lại lịch sử. Không đọc pixel video về JavaScript ở mỗi khung hình.
- `lighting.js` tính đóng góp của mỗi ô theo diện tích, hướng bề mặt và khoảng cách. Đây là xấp xỉ ánh sáng từ nguồn có diện tích. Nó giữ được chênh lệch trái/phải và sáng/tối. Đèn lối đi và biển thoát hiểm độc lập. Không có phép đo quang học của phòng thật hoặc tính che khuất ánh sáng riêng cho từng khán giả.
- `screenFrame.js` chiếu bốn góc màn hình vào hệ tọa độ của camera rồi đặt [trình phát YouTube](https://developers.google.com/youtube/iframe_api_reference) vào đó. Rạp giữ vùng điều khiển và kích thước theo [quy định nhúng](https://developers.google.com/youtube/terms/required-minimum-functionality). Khi quay ra sau, trình phát tạm dừng. Chọn **Về màn chiếu** để quay lại. Trình duyệt chỉ yêu cầu tự phát khi nhìn thấy hơn nửa trình phát và tab đang hiển thị. Phim mẫu tôn trọng thiết lập giảm chuyển động và tiết kiệm dữ liệu. Không trích xuất luồng hoặc lấy mẫu pixel trong iframe.

### Kiểm chứng

Với máy chủ dev cục bộ, chạy thêm các lệnh sau. Hai bài thử trình duyệt dùng Chromium và Playwright đã cài ngoài dự án.

```sh
node --test tests/projection.test.mjs
NEX_TEST_URL=http://127.0.0.1:5173 node tests/browser/projection.cjs
NEX_TEST_URL=http://127.0.0.1:5173 node tests/browser/theatre.cjs
```

`tests/fixtures/projection.mp4` là mẫu kiểm định tự tạo. Bài thử đo ảnh kết quả trên hai vách, đệm ghế và thảm khi chuyển đen, xám, trắng và đổi chỗ hai nửa đỏ/xanh. Nó kiểm tra tắt ánh sáng động vẫn giữ nội dung màn hình. Bản thử cuộc gọi kiểm tra cùng một video, mic và kết nối khi đổi góc.

## Chạy và kiểm tra

Dùng `npm run dev`, mở `/seat-map-3d` trên máy cục bộ để thử phòng 30 và 63 chỗ. Trang mẫu không tạo đơn. Có thể thử hai vị trí ghế E1–E2 và so sánh hai hàng A và D. Để thử luồng thật, vào một suất còn chỗ qua giao diện khách hàng.

```sh
node --test tests/auditorium.test.mjs tests/seat-map-3d.test.mjs tests/seat-selection-rules.test.mjs
npm run lint
npm run build
```

Có thể chạy thêm `NEX_TEST_URL=http://localhost:5173 node tests/browser/theatre.cjs` khi đã có Playwright và Chromium. Dùng biến `CHROMIUM_PATH` để chọn tệp thực thi Chromium cục bộ.

## Dựng lại mô hình

Mã nguồn mô hình nằm tại `tools/blender/auditorium.py`. Từ thư mục gốc frontend, dùng Blender 4.5 LTS để tạo lại `src/assets/theatre/recliner.glb`. Tệp GLB đã được lưu trong repo nên ứng dụng chạy bình thường khi máy không có Blender.

```sh
blender --background --factory-startup --python tools/blender/auditorium.py
```

### Ghế đôi

Với `DoRongCot=2`, trình dựng đặt một khung `Loveseat` tại tâm của hai cột. Hai tựa đầu, đệm trái và đệm phải nằm trên cùng một bệ. Tay vịn `Arm` có hốc để ly ở hai đầu ngoài. Hai ghế kề nhau dùng chung tay vịn tại ranh giới cột. Mỗi vị trí mắt cách tâm khung 0,465 m theo lưới mô phỏng hiện tại. Rê chuột từ E1 sang E2 hoặc nhấn giữ từng nửa trên màn hình cảm ứng để đổi góc nhìn. Cả hai thao tác đều giữ nguyên đơn vị bán E1–E2.

Để xuất riêng một ghế đôi đã gắn hai tay vịn, truyền `NEX_BLEND` hoặc `NEX_LOVESEAT` vào lệnh chạy Blender. Lệnh dưới đây xuất cả hai định dạng.

```sh
NEX_BLEND="$PWD/Loveseat.blend" NEX_LOVESEAT="$PWD/Loveseat.glb" \
  blender --background --factory-startup --python tools/blender/auditorium.py
```

Bản dùng trong web vẫn được xuất vào `src/assets/theatre/recliner.glb`. Tệp này có năm phần dùng lại giữa các hàng ghế gồm `Shell`, `Loveseat`, `Arm`, `Guest` và `GuestLong`. Giữ tên, gốc tọa độ, trục và thuộc tính màu đỉnh khi thay mô hình. Màu đỉnh lưu bóng tiếp xúc và xác định vùng vải đổi màu theo trạng thái vé.

## Tham khảo

- [seats.movie](https://seats.movie/guides/3d-seat-view) minh họa cách so sánh tầm nhìn trên một sơ đồ ghế.
- [Codrops CinemaSeatPreview](https://github.com/codrops/CinemaSeatPreview) minh họa chuyển động từ toàn cảnh xuống ghế.
- [Three.js InstancedMesh](https://threejs.org/docs/pages/InstancedMesh.html) giải thích cách dùng chung hình học giữa nhiều đối tượng.
- [Vista Loveseat](https://www.theacousticdesign.com/solutions/seat-collections/momentis-vista-loveseat) và [Riva Twin Heritage](https://figueras.com/seating/riva-twin-heritage-4303/) là tham khảo hình dáng ghế đôi. Toàn bộ hình học trong ứng dụng được dựng bằng mã Blender ở trên.

## Xem trong khi gọi Nex AI

Khi đã chọn suất, bấm **Xem 3D** hoặc nói “Cho mình xem từ D3”. Tính năng dùng cùng một kết nối WebRTC với cuộc gọi. Trên điện thoại, có thể đổi góc bằng danh sách dưới màn chiếu, quay về 2D hoặc tắt mic mà vẫn ở trong cuộc gọi.

Công cụ `select_seats` có thêm 11 thao tác đọc và điều khiển góc nhìn.

| Thao tác | Kết quả |
|---|---|
| `preview` | Danh sách trống mở vị trí đang xem hoặc ghế đã chọn. Một nhãn mở vị trí cụ thể. Hai nhãn cho phép so sánh. |
| `view_left`, `view_right`, `view_forward`, `view_back` | Di chuyển camera sang vị trí bên cạnh hoặc hàng trước/sau. Hai nửa ghế đôi có chung giá và mã ghế. |
| `overview`, `top` | Nhìn toàn phòng hoặc từ trên cao. |
| `lights_on`, `lights_off` | Bật đèn hoặc giảm ánh sáng. |
| `audience_on`, `audience_off` | Hiện hoặc ẩn khán giả mô phỏng phía trước. |

Các thao tác trên chỉ dùng dữ liệu sơ đồ hiện tại. `preview.seat` là vị trí mắt, `preview.unit` là nhãn đơn vị bán, `selected` là các ghế đã chọn. Nếu vị trí đang xem chưa được chọn, ứng dụng trả `preview_only` và chặn chốt nhầm nhóm cũ. Chạm **Về ghế đã chọn** để xem lại hoặc chọn ghế mong muốn. Giá và tình trạng do backend cung cấp. Góc mở và độ lệch chỉ là số ước tính.

Dùng `TEST_3D=1` khi chạy `tests/browser/call-workspace.cjs` để kiểm tra mô phỏng WebRTC. Bài thử này dùng rạp mẫu 5×6, hai suất Inception trở lên và các ghế đôi hàng E. Cần triển khai frontend tương thích trước backend để phiên gọi mới hiểu toàn bộ thao tác.
