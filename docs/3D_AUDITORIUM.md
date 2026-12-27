# Phòng chiếu 3D của NexCinema

## Chọn ghế

Trong bước chọn ghế, chuyển sang **3D**. Chạm một lần để chọn hoặc bỏ ghế. Trên máy tính, trỏ chuột vào ghế để xem trước. Trên màn hình cảm ứng, nhấn giữ một vị trí để vào tầm nhìn của ghế mà không thay đổi lựa chọn. Kéo để xoay, chụm hai ngón để điều chỉnh độ phóng đại.

Bấm **Xem từ …** để ngồi thử. Dùng mũi tên hoặc danh sách ghế để so sánh góc nhìn. Nút **Chọn** hoặc **Bỏ** thao tác trên đúng đơn vị đặt vé. Hai vị trí của ghế đôi có góc nhìn riêng và dùng chung một lần chọn, một mức giá. Nút khán giả hiển thị người ngồi giả định ở các hàng phía trước. Các hình này không phản ánh số vé bán ra.

Dùng Tab để vào bản đồ, phím mũi tên để di chuyển, phím cách để chọn và Enter để xem từ ghế. Escape quay về sơ đồ. Khi thiết bị không có WebGL 2 hoặc mất ngữ cảnh đồ họa, trang chuyển về sơ đồ 2D và giữ các lựa chọn còn hiệu lực.

## Dữ liệu và giới hạn

- Sơ đồ hàng, số cột, lối đi, ghế đôi, trạng thái và giá lấy từ cùng dữ liệu với giao diện 2D. Phòng có lối đi ngang vẫn giữ chỉ số vật lý của các hàng tiếp theo.
- Kích thước ghế, độ dốc sàn, độ cao mắt và kích thước màn chiếu là ước lượng. Để hiệu chỉnh các thông số này, xem `src/utils/seatMap3DHelper.js`. Góc màn chiếu là góc ngang giữa hai cạnh. Độ lệch tâm đo từ hướng thẳng về trước đến giữa màn hình.
- Màn hình dùng hình ảnh phim khi trình duyệt được phép tải ảnh. Tranh phong cảnh tạo cục bộ sẽ thay thế khi thiếu ảnh hoặc máy chủ ảnh không cho phép CORS.
- Trang đặt vé chỉ nạp Three.js và mô hình khi vào 3D. Bộ dựng giữ nguyên canvas khi nhận thay đổi trạng thái và giá. Các ghế dùng lại hình học thông qua `InstancedMesh`. Đổi phòng hoặc thay đổi cấu trúc vật lý sẽ dựng lại cảnh.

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

Để lưu thêm cảnh nguồn, đặt `NEX_BLEND` thành đường dẫn tệp `.blend` khi chạy lệnh. Mô hình dùng năm phần `Shell`, `Arm`, `Bridge`, `Guest` và `GuestLong`. Màu đỉnh lưu bóng tiếp xúc của đệm ghế. Khi thay mô hình, giữ tên, trục và thuộc tính màu để phần ánh sáng và ghế đôi hoạt động đúng.

## Tham khảo

- [seats.movie](https://seats.movie/guides/3d-seat-view) minh họa cách so sánh tầm nhìn trên một sơ đồ ghế.
- [Codrops CinemaSeatPreview](https://github.com/codrops/CinemaSeatPreview) minh họa chuyển động từ toàn cảnh xuống ghế.
- [Three.js InstancedMesh](https://threejs.org/docs/pages/InstancedMesh.html) giải thích cách dùng chung hình học giữa nhiều đối tượng.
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
