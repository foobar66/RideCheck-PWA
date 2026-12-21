     try {
       if (localStorage.getItem("ridecheck_theme_v1") === "light") {
         document.documentElement.dataset.theme = "light";
         document.querySelector('meta[name="theme-color"]')?.setAttribute("content", "#f3f5f8");
       }
     } catch (_) {}
