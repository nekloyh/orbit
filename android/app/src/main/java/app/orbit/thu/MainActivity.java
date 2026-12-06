package app.orbit.thu;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Plugin viết tay của bộ thử v0.17 (C7b, C7g): phải đăng ký trước super.onCreate.
        registerPlugin(OrbitLabPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }
}
