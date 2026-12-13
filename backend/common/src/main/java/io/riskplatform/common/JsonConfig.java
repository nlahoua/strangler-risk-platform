package io.riskplatform.common;

import com.fasterxml.jackson.core.JsonGenerator;
import com.fasterxml.jackson.databind.SerializerProvider;
import com.fasterxml.jackson.databind.module.SimpleModule;
import com.fasterxml.jackson.databind.ser.std.StdSerializer;
import org.springframework.boot.autoconfigure.jackson.Jackson2ObjectMapperBuilderCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.io.IOException;
import java.math.BigDecimal;

/**
 * JSON output: floating-point numbers always in plain notation ({@code 13100000} instead of {@code 1.31E7}),
 * so that amounts stay readable in raw responses.
 */
@Configuration
public class JsonConfig {

    @Bean
    public Jackson2ObjectMapperBuilderCustomizer plainDoubles() {
        SimpleModule module = new SimpleModule("plain-doubles");
        module.addSerializer(Double.class, new PlainDoubleSerializer());
        module.addSerializer(Double.TYPE, new PlainDoubleSerializer());
        return builder -> builder.modulesToInstall(module);
    }

    static final class PlainDoubleSerializer extends StdSerializer<Double> {

        PlainDoubleSerializer() {
            super(Double.class);
        }

        @Override
        public void serialize(Double value, JsonGenerator gen, SerializerProvider provider) throws IOException {
            if (value.isNaN() || value.isInfinite()) {
                gen.writeNumber(value);
            } else {
                gen.writeNumber(BigDecimal.valueOf(value).toPlainString());
            }
        }
    }
}
